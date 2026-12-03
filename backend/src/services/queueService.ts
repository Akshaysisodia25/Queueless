import {
  AppointmentStatus,
  QueueEntryStatus,
  QueueEventType,
  QueueStatus,
  UserRole
} from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { computeEstimatedWaitMinutes } from '../providers/demoProviderAdapter.js';
import { socketHub } from '../sockets/socketHub.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { formatInTimezone, getMinutesUntil } from '../utils/time.js';
import { notificationService } from './notificationService.js';
import { reschedulingService } from './reschedulingService.js';

export class QueueService {
  private async verifyProviderAdminAccess(providerId: string, userId: string, role: UserRole) {
    if (role === UserRole.SYSTEM_ADMIN) return;
    if (role !== UserRole.PROVIDER_ADMIN) {
      throw new ForbiddenError('Provider admin role required');
    }
    const provider = await prisma.provider.findUnique({
      where: { id: providerId },
      select: { adminUserId: true }
    });
    if (!provider) {
      throw new NotFoundError('Provider not found');
    }
    if (provider.adminUserId !== userId) {
      throw new ForbiddenError('You are not assigned as administrator for this provider');
    }
  }

  async getQueueByAppointment(appointmentId: string, userId: string, role: UserRole) {
    const appt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        provider: true,
        service: true,
        slot: true,
        queueEntry: {
          include: {
            queue: {
              include: {
                entries: {
                  where: {
                    status: {
                      in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED, QueueEntryStatus.SERVING]
                    }
                  },
                  orderBy: { position: 'asc' }
                }
              }
            }
          }
        }
      }
    });

    if (!appt) {
      throw new NotFoundError('Appointment not found');
    }

    const isOwner = appt.userId === userId;
    const isAdmin =
      role === UserRole.SYSTEM_ADMIN ||
      (role === UserRole.PROVIDER_ADMIN && appt.provider.adminUserId === userId);
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('Not authorized to view this queue');
    }

    if (!appt.queueEntry) {
      return {
        appointmentId: appt.id,
        bookingReference: appt.bookingReference,
        status: appt.status,
        hasQueue: false,
        estimatedWaitMinutes: null,
        isEstimate: true,
        note: 'No live queue entry attached to this appointment'
      };
    }

    const queue = appt.queueEntry.queue;
    const waitingAhead = queue.entries.filter(
      (e) =>
        (e.status === QueueEntryStatus.WAITING || e.status === QueueEntryStatus.CALLED) &&
        e.position < appt.queueEntry!.position
    ).length;

    const currentlyServing = queue.entries.filter(
      (e) => e.status === QueueEntryStatus.SERVING
    ).length;

    const { estimatedWaitMinutes, note } = computeEstimatedWaitMinutes({
      customersAhead: waitingAhead,
      activeCounters: queue.activeCounters,
      averageServiceMinutes: queue.averageServiceMinutes,
      delayMinutes: queue.delayMinutes,
      queueStatus: queue.status
    });

    return {
      appointmentId: appt.id,
      bookingReference: appt.bookingReference,
      appointmentStatus: appt.status,
      providerName: appt.provider.name,
      isDemo: appt.provider.isDemo,
      serviceName: appt.service.name,
      slotStartTime: appt.slot.startTime.toISOString(),
      hasQueue: true,
      queueId: queue.id,
      queueStatus: queue.status,
      tokenNumber: appt.queueEntry.tokenNumber,
      entryStatus: appt.queueEntry.status,
      position: appt.queueEntry.position,
      customersAhead: waitingAhead,
      currentlyServing,
      activeCounters: queue.activeCounters,
      averageServiceMinutes: Math.round(queue.averageServiceMinutes * 10) / 10,
      delayMinutes: queue.delayMinutes,
      estimatedWaitMinutes,
      estimatedAt: queue.lastUpdatedAt.toISOString(),
      isEstimate: true,
      note
    };
  }

  async getQueueHistory(appointmentId: string, userId: string, role: UserRole) {
    const queueView = await this.getQueueByAppointment(appointmentId, userId, role);
    if (!queueView.hasQueue || !queueView.queueId) {
      return [];
    }
    return prisma.queueEvent.findMany({
      where: { queueId: queueView.queueId },
      orderBy: { createdAt: 'desc' },
      take: 30
    });
  }

  /**
   * Recalculates positions, average service duration (from completed records when >= 3 exist),
   * and waiting-time estimates for all waiting entries in the queue.
   */
  async recalculateQueueEstimates(queueId: string, reason?: string, eventType?: QueueEventType) {
    const queue = await prisma.queue.findUnique({
      where: { id: queueId },
      include: {
        provider: true,
        service: true,
        entries: {
          include: { appointment: true },
          orderBy: { joinedAt: 'asc' }
        }
      }
    });
    if (!queue) throw new NotFoundError('Queue not found');

    // Update average service duration using completed records when at least 3 completed samples exist
    const completedSamples = queue.entries
      .filter((e) => e.status === QueueEntryStatus.COMPLETED && e.serviceStartedAt && e.completedAt)
      .slice(-10)
      .map((e) => Math.max(1, (e.completedAt!.getTime() - e.serviceStartedAt!.getTime()) / 60000));

    let avgMinutes = queue.averageServiceMinutes;
    if (completedSamples.length >= 3) {
      const sum = completedSamples.reduce((acc, v) => acc + v, 0);
      avgMinutes = Math.round((sum / completedSamples.length) * 10) / 10;
    }

    const activeWaiting = queue.entries.filter(
      (e) => e.status === QueueEntryStatus.WAITING || e.status === QueueEntryStatus.CALLED
    );

    const previousSampleWait = activeWaiting[0]?.estimatedWaitMinutes ?? null;

    for (let idx = 0; idx < activeWaiting.length; idx++) {
      const entry = activeWaiting[idx];
      const position = idx + 1;
      const customersAhead = idx;
      const { estimatedWaitMinutes } = computeEstimatedWaitMinutes({
        customersAhead,
        activeCounters: queue.activeCounters,
        averageServiceMinutes: avgMinutes,
        delayMinutes: queue.delayMinutes,
        queueStatus: queue.status
      });

      await prisma.queueEntry.update({
        where: { id: entry.id },
        data: { position, estimatedWaitMinutes }
      });

      const payload = {
        appointmentId: entry.appointmentId,
        queueId: queue.id,
        tokenNumber: entry.tokenNumber,
        position,
        customersAhead,
        activeCounters: queue.activeCounters,
        delayMinutes: queue.delayMinutes,
        estimatedWaitMinutes,
        queueStatus: queue.status,
        estimatedAt: new Date().toISOString(),
        isEstimate: true
      };

      socketHub.emitToAppointment(entry.appointmentId, 'queue.updated', payload);
      socketHub.emitToUser(entry.appointment.userId, 'queue.updated', payload);

      // Turn-close alert when <= 1 ahead (or 2 per user preference)
      if (customersAhead <= 1 && entry.appointment.userId) {
        await notificationService.dispatchMultiChannel({
          userId: entry.appointment.userId,
          appointmentId: entry.appointmentId,
          title: 'Your Turn Is Approaching',
          content: `Token ${entry.tokenNumber} at ${queue.provider.name} is almost up (${customersAhead} ahead). Please be ready near the counter.`,
          dedupBase: `turn-near-${entry.appointmentId}-${position}`
        });
      }
    }

    const tailWait = computeEstimatedWaitMinutes({
      customersAhead: activeWaiting.length,
      activeCounters: queue.activeCounters,
      averageServiceMinutes: avgMinutes,
      delayMinutes: queue.delayMinutes,
      queueStatus: queue.status
    }).estimatedWaitMinutes;

    await prisma.queue.update({
      where: { id: queue.id },
      data: {
        averageServiceMinutes: avgMinutes,
        lastUpdatedAt: new Date()
      }
    });

    if (eventType) {
      await prisma.queueEvent.create({
        data: {
          queueId: queue.id,
          eventType,
          previousWaitMinutes: previousSampleWait,
          updatedWaitMinutes: tailWait,
          customersAhead: activeWaiting.length,
          activeCounters: queue.activeCounters,
          reason
        }
      });
    }

    socketHub.emitToProvider(queue.providerId, 'queue.updated', {
      queueId: queue.id,
      providerId: queue.providerId,
      activeCounters: queue.activeCounters,
      waitingCount: activeWaiting.length,
      estimatedWaitMinutes: tailWait,
      status: queue.status
    });

    return { queueId: queue.id, waitingCount: activeWaiting.length, tailWait };
  }

  async serveNext(queueId: string, adminUserId: string, role: UserRole) {
    const queue = await prisma.queue.findUnique({ where: { id: queueId } });
    if (!queue) throw new NotFoundError('Queue not found');
    await this.verifyProviderAdminAccess(queue.providerId, adminUserId, role);

    const nextEntry = await prisma.queueEntry.findFirst({
      where: { queueId, status: { in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED] } },
      orderBy: { position: 'asc' },
      include: { appointment: true }
    });

    if (!nextEntry) {
      throw new BadRequestError('No waiting customers in this queue');
    }

    await prisma.$transaction([
      prisma.queueEntry.update({
        where: { id: nextEntry.id },
        data: {
          status: QueueEntryStatus.SERVING,
          serviceStartedAt: new Date(),
          estimatedWaitMinutes: 0
        }
      }),
      prisma.appointment.update({
        where: { id: nextEntry.appointmentId },
        data: { status: AppointmentStatus.IN_SERVICE }
      })
    ]);

    await this.recalculateQueueEstimates(
      queueId,
      `Started serving token ${nextEntry.tokenNumber}`,
      QueueEventType.CUSTOMER_SERVED
    );

    socketHub.emitToUser(nextEntry.appointment.userId, 'appointment.updated', {
      appointmentId: nextEntry.appointmentId,
      status: AppointmentStatus.IN_SERVICE,
      tokenNumber: nextEntry.tokenNumber
    });

    return { servedToken: nextEntry.tokenNumber, appointmentId: nextEntry.appointmentId };
  }

  async completeCurrentService(queueId: string, adminUserId: string, role: UserRole) {
    const queue = await prisma.queue.findUnique({ where: { id: queueId } });
    if (!queue) throw new NotFoundError('Queue not found');
    await this.verifyProviderAdminAccess(queue.providerId, adminUserId, role);

    const servingEntry = await prisma.queueEntry.findFirst({
      where: { queueId, status: QueueEntryStatus.SERVING },
      orderBy: { serviceStartedAt: 'asc' },
      include: { appointment: true }
    });

    if (!servingEntry) {
      throw new BadRequestError('No customer is currently being served in this queue');
    }

    await prisma.$transaction([
      prisma.queueEntry.update({
        where: { id: servingEntry.id },
        data: {
          status: QueueEntryStatus.COMPLETED,
          completedAt: new Date()
        }
      }),
      prisma.appointment.update({
        where: { id: servingEntry.appointmentId },
        data: { status: AppointmentStatus.COMPLETED }
      })
    ]);

    await this.recalculateQueueEstimates(
      queueId,
      `Completed service for token ${servingEntry.tokenNumber}`,
      QueueEventType.SERVICE_COMPLETED
    );

    socketHub.emitToUser(servingEntry.appointment.userId, 'appointment.updated', {
      appointmentId: servingEntry.appointmentId,
      status: AppointmentStatus.COMPLETED,
      tokenNumber: servingEntry.tokenNumber
    });

    return { completedToken: servingEntry.tokenNumber, appointmentId: servingEntry.appointmentId };
  }

  async updateQueueCounters(
    queueId: string,
    adminUserId: string,
    role: UserRole,
    updates: {
      activeCounters?: number;
      status?: QueueStatus;
      averageServiceMinutes?: number;
      delayMinutes?: number;
    }
  ) {
    const queue = await prisma.queue.findUnique({ where: { id: queueId } });
    if (!queue) throw new NotFoundError('Queue not found');
    await this.verifyProviderAdminAccess(queue.providerId, adminUserId, role);

    const updated = await prisma.queue.update({
      where: { id: queueId },
      data: {
        ...(updates.activeCounters !== undefined ? { activeCounters: updates.activeCounters } : {}),
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.averageServiceMinutes !== undefined
          ? { averageServiceMinutes: updates.averageServiceMinutes }
          : {}),
        ...(updates.delayMinutes !== undefined ? { delayMinutes: updates.delayMinutes } : {})
      }
    });

    await this.recalculateQueueEstimates(
      queueId,
      `Queue settings updated (counters=${updated.activeCounters}, status=${updated.status})`,
      QueueEventType.COUNTER_CHANGED
    );

    return updated;
  }

  async simulateDelay(
    queueId: string,
    adminUserId: string,
    role: UserRole,
    delayMinutes: number,
    reason: string
  ) {
    const queue = await prisma.queue.findUnique({ where: { id: queueId } });
    if (!queue) throw new NotFoundError('Queue not found');
    await this.verifyProviderAdminAccess(queue.providerId, adminUserId, role);

    const newDelay = queue.delayMinutes + delayMinutes;
    await prisma.queue.update({
      where: { id: queueId },
      data: {
        delayMinutes: newDelay,
        status: QueueStatus.DELAYED
      }
    });

    const recalc = await this.recalculateQueueEstimates(
      queueId,
      `Simulated delay +${delayMinutes}m: ${reason}`,
      QueueEventType.DELAY_SIMULATED
    );

    await prisma.queueEvent.create({
      data: {
        queueId,
        eventType: QueueEventType.WAIT_TIME_INCREASED,
        updatedWaitMinutes: recalc.tailWait,
        customersAhead: recalc.waitingCount,
        activeCounters: queue.activeCounters,
        reason
      }
    });

    const delayActions = await reschedulingService.handleSignificantQueueDelay(
      queueId,
      recalc.tailWait ?? newDelay,
      reason
    );

    return {
      queueId,
      totalDelayMinutes: newDelay,
      updatedEstimatedWaitMinutes: recalc.tailWait,
      delayActions
    };
  }

  /**
   * Authoritative backend monitoring pass (also triggered by n8n workflow or internal scheduler).
   * Checks upcoming appointment reminders and significant queue wait-time changes.
   */
  async monitorActiveQueuesAndReminders() {
    const now = new Date();
    const activeAppointments = await prisma.appointment.findMany({
      where: {
        status: { in: [AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN] }
      },
      include: {
        provider: true,
        service: true,
        slot: true,
        user: { include: { preference: true } },
        queueEntry: { include: { queue: true } }
      }
    });

    let remindersSent = 0;
    let queuesRefreshed = 0;
    const processedQueues = new Set<string>();

    for (const appt of activeAppointments) {
      if (appt.user.email === 'walkin.pool@queueless.demo') continue;

      // 1. Appointment reminder check (default 30 mins before)
      const minsUntil = getMinutesUntil(appt.slot.startTime, now);
      const notifPref = (appt.user.preference?.notificationPreferences as Record<string, unknown>) ?? {};
      const reminderWindow = Number(notifPref.reminderMinutesBefore ?? 30);

      if (minsUntil > 0 && minsUntil <= reminderWindow) {
        const res = await notificationService.dispatchMultiChannel({
          userId: appt.userId,
          appointmentId: appt.id,
          title: 'Upcoming Appointment Reminder',
          content: `Reminder: Your ${appt.service.name} appointment at ${appt.provider.name} is at ${formatInTimezone(appt.slot.startTime, appt.user.preference?.timezone ?? 'Asia/Kolkata')} (Ref: ${appt.bookingReference}).`,
          dedupBase: `reminder-${appt.id}`
        });
        if (res.some((r) => !r.deduplicated)) {
          remindersSent++;
        }
      }

      // 2. Refresh queue estimates once per unique queue
      if (appt.queueEntry && !processedQueues.has(appt.queueEntry.queueId)) {
        processedQueues.add(appt.queueEntry.queueId);
        await this.recalculateQueueEstimates(appt.queueEntry.queueId);
        queuesRefreshed++;
      }
    }

    return {
      checkedAt: now.toISOString(),
      activeUserAppointments: activeAppointments.filter(
        (a) => a.user.email !== 'walkin.pool@queueless.demo'
      ).length,
      queuesRefreshed,
      remindersSent
    };
  }
}

export const queueService = new QueueService();
