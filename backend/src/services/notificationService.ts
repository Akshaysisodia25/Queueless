import nodemailer from 'nodemailer';
import { NotificationChannel, NotificationDeliveryStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { socketHub } from '../sockets/socketHub.js';
import { logger } from '../utils/logger.js';

interface SendNotificationInput {
  userId: string;
  appointmentId?: string;
  channel: NotificationChannel;
  title: string;
  content: string;
  deduplicationKey: string;
}

export class NotificationService {
  private mailTransporter: nodemailer.Transporter | null = null;

  private getTransporter() {
    if (!env.SMTP_HOST) return null;
    if (!this.mailTransporter) {
      this.mailTransporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: env.SMTP_USER
          ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
          : undefined
      });
    }
    return this.mailTransporter;
  }

  async createAndDispatch(input: SendNotificationInput) {
    // Deduplication check
    const existing = await prisma.notification.findUnique({
      where: { deduplicationKey: input.deduplicationKey }
    });
    if (existing) {
      return { deduplicated: true, notification: existing };
    }

    const notification = await prisma.notification.create({
      data: {
        userId: input.userId,
        appointmentId: input.appointmentId,
        channel: input.channel,
        title: input.title,
        content: input.content,
        deliveryStatus: NotificationDeliveryStatus.PENDING,
        deduplicationKey: input.deduplicationKey
      }
    });

    const delivered = await this.deliverNotification(notification.id);
    return { deduplicated: false, notification: delivered };
  }

  async dispatchMultiChannel(params: {
    userId: string;
    appointmentId?: string;
    title: string;
    content: string;
    dedupBase: string;
  }) {
    const pref = await prisma.userPreference.findUnique({
      where: { userId: params.userId }
    });

    const channelsPref = (pref?.notificationPreferences as Record<string, unknown> | undefined) ?? {
      inApp: true,
      email: false,
      telegram: false
    };

    const channels: NotificationChannel[] = [];
    if (channelsPref.inApp !== false) channels.push(NotificationChannel.IN_APP);
    if (channelsPref.email === true) channels.push(NotificationChannel.EMAIL);
    if (channelsPref.telegram === true && pref?.telegramChatId) {
      channels.push(NotificationChannel.TELEGRAM);
    }

    const results = [];
    for (const channel of channels) {
      const res = await this.createAndDispatch({
        userId: params.userId,
        appointmentId: params.appointmentId,
        channel,
        title: params.title,
        content: params.content,
        deduplicationKey: `${params.dedupBase}:${channel}`
      });
      results.push(res);
    }
    return results;
  }

  async deliverNotification(notificationId: string) {
    const notif = await prisma.notification.findUnique({
      where: { id: notificationId },
      include: {
        user: {
          include: { preference: true }
        }
      }
    });

    if (!notif) return null;
    if (notif.deliveryStatus === NotificationDeliveryStatus.SENT) return notif;

    try {
      if (notif.channel === NotificationChannel.IN_APP) {
        socketHub.emitToUser(notif.userId, 'notification.created', {
          id: notif.id,
          title: notif.title,
          content: notif.content,
          appointmentId: notif.appointmentId,
          channel: notif.channel,
          createdAt: notif.createdAt.toISOString()
        });

        return await prisma.notification.update({
          where: { id: notif.id },
          data: {
            deliveryStatus: NotificationDeliveryStatus.SENT,
            sentAt: new Date()
          }
        });
      }

      if (notif.channel === NotificationChannel.TELEGRAM) {
        const chatId = notif.user.preference?.telegramChatId;
        if (!env.TELEGRAM_BOT_TOKEN || !chatId) {
          return await prisma.notification.update({
            where: { id: notif.id },
            data: {
              deliveryStatus: NotificationDeliveryStatus.SKIPPED,
              lastError: 'Telegram Bot token or user chat ID not configured'
            }
          });
        }

        const resp = await fetch(
          `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: `*${notif.title}*\n\n${notif.content}`,
              parse_mode: 'Markdown'
            }),
            signal: AbortSignal.timeout(8000)
          }
        );

        if (!resp.ok) {
          throw new Error(`Telegram API returned HTTP ${resp.status}`);
        }

        return await prisma.notification.update({
          where: { id: notif.id },
          data: {
            deliveryStatus: NotificationDeliveryStatus.SENT,
            sentAt: new Date()
          }
        });
      }

      if (notif.channel === NotificationChannel.EMAIL) {
        const transporter = this.getTransporter();
        if (!transporter) {
          return await prisma.notification.update({
            where: { id: notif.id },
            data: {
              deliveryStatus: NotificationDeliveryStatus.SKIPPED,
              lastError: 'SMTP not configured'
            }
          });
        }

        await transporter.sendMail({
          from: env.SMTP_FROM,
          to: notif.user.email,
          subject: `[QueueLess AI] ${notif.title}`,
          text: notif.content
        });

        return await prisma.notification.update({
          where: { id: notif.id },
          data: {
            deliveryStatus: NotificationDeliveryStatus.SENT,
            sentAt: new Date()
          }
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn('Notification delivery failed', { notificationId, error: msg });
      return await prisma.notification.update({
        where: { id: notif.id },
        data: {
          deliveryStatus: NotificationDeliveryStatus.FAILED,
          retryCount: { increment: 1 },
          lastError: msg
        }
      });
    }

    return notif;
  }

  async processPendingNotifications(limit = 50) {
    const pending = await prisma.notification.findMany({
      where: {
        deliveryStatus: { in: [NotificationDeliveryStatus.PENDING, NotificationDeliveryStatus.FAILED] },
        retryCount: { lt: 3 }
      },
      orderBy: { createdAt: 'asc' },
      take: limit
    });

    const processed = [];
    for (const item of pending) {
      const updated = await this.deliverNotification(item.id);
      processed.push({ id: item.id, status: updated?.deliveryStatus });
    }
    return processed;
  }
}

export const notificationService = new NotificationService();
