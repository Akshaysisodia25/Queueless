import { ApprovalActionType, NotificationChannel } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { approvalService } from '../../services/approvalService.js';
import { notificationService } from '../../services/notificationService.js';
import { reschedulingService } from '../../services/reschedulingService.js';
import { NotFoundError } from '../../utils/errors.js';

export class NotificationReschedulingAgent {
  readonly name = 'NotificationReschedulingAgent';

  async findAlternatives(params: {
    appointmentId: string;
    userId: string;
    maxDistanceKm?: number;
    sameProviderOnly?: boolean;
  }) {
    return reschedulingService.findAlternativeSlots(params);
  }

  async requestRescheduleConfirmation(params: {
    userId: string;
    conversationId?: string;
    agentRunId?: string;
    appointmentId: string;
    newSlotId: string;
    reason?: string;
  }) {
    const slot = await prisma.appointmentSlot.findUnique({
      where: { id: params.newSlotId },
      include: { provider: true, service: true }
    });
    if (!slot) throw new NotFoundError('Replacement slot not found');

    const summary = `Reschedule appointment to ${slot.provider.name} (${slot.service.name}) at ${slot.startTime.toISOString()}`;
    return approvalService.createApprovalRequest({
      userId: params.userId,
      conversationId: params.conversationId,
      agentRunId: params.agentRunId,
      providerId: slot.providerId,
      slotId: slot.id,
      appointmentId: params.appointmentId,
      actionType: ApprovalActionType.RESCHEDULE_APPOINTMENT,
      actionParameters: {
        previousAppointmentId: params.appointmentId,
        newSlotId: slot.id,
        reason: params.reason ?? 'User requested rescheduling'
      },
      summary
    });
  }

  async executeReschedule(params: {
    appointmentId: string;
    userId: string;
    newSlotId: string;
    approvalRequestId?: string;
    reason?: string;
  }) {
    return reschedulingService.executeDirectReschedule(params);
  }

  async sendNotification(params: {
    userId: string;
    appointmentId?: string;
    title: string;
    content: string;
    channel?: NotificationChannel;
    deduplicationKey?: string;
  }) {
    if (params.channel && params.deduplicationKey) {
      return notificationService.createAndDispatch({
        userId: params.userId,
        appointmentId: params.appointmentId,
        channel: params.channel,
        title: params.title,
        content: params.content,
        deduplicationKey: params.deduplicationKey
      });
    }
    return notificationService.dispatchMultiChannel({
      userId: params.userId,
      appointmentId: params.appointmentId,
      title: params.title,
      content: params.content,
      dedupBase: params.deduplicationKey ?? `agent-notif-${Date.now()}`
    });
  }
}

export const notificationReschedulingAgent = new NotificationReschedulingAgent();
