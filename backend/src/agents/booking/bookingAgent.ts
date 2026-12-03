import { ApprovalActionType, ApprovalStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { getProviderAdapter } from '../../providers/providerAdapterFactory.js';
import { approvalService } from '../../services/approvalService.js';
import { notificationService } from '../../services/notificationService.js';
import { socketHub } from '../../sockets/socketHub.js';
import { ForbiddenError, NotFoundError } from '../../utils/errors.js';

export class BookingAgent {
  readonly name = 'BookingAgent';

  async requestConfirmation(params: {
    userId: string;
    conversationId?: string;
    agentRunId?: string;
    providerId: string;
    serviceId: string;
    slotId: string;
    notes?: string;
  }) {
    const [provider, slot] = await Promise.all([
      prisma.provider.findUnique({ where: { id: params.providerId } }),
      prisma.appointmentSlot.findUnique({
        where: { id: params.slotId },
        include: { service: true }
      })
    ]);

    if (!provider) throw new NotFoundError('Provider not found');
    if (!slot || slot.providerId !== params.providerId) {
      throw new NotFoundError('Appointment slot not found for this provider');
    }

    const summary = `Book ${slot.service.name} at ${provider.name} for ${slot.startTime.toISOString()}`;
    return approvalService.createApprovalRequest({
      userId: params.userId,
      conversationId: params.conversationId,
      agentRunId: params.agentRunId,
      providerId: params.providerId,
      slotId: params.slotId,
      actionType: ApprovalActionType.BOOK_APPOINTMENT,
      actionParameters: {
        providerId: params.providerId,
        serviceId: params.serviceId,
        slotId: params.slotId,
        notes: params.notes
      },
      summary
    });
  }

  async executeBooking(params: {
    userId: string;
    providerId: string;
    serviceId: string;
    slotId: string;
    approvalRequestId: string;
    idempotencyKey?: string;
    notes?: string;
  }) {
    if (!params.approvalRequestId) {
      throw new ForbiddenError('Explicit user approvalRequestId is required to execute a booking');
    }

    const approval = await approvalService.validateAndConsumeApproval({
      approvalId: params.approvalRequestId,
      userId: params.userId,
      expectedActionType: ApprovalActionType.BOOK_APPOINTMENT,
      expectedProviderId: params.providerId,
      expectedSlotId: params.slotId
    });

    // If approval is still PENDING (e.g. conversational approval), claim it atomically first
    if (approval.status === ApprovalStatus.PENDING) {
      await prisma.approvalRequest.update({
        where: { id: approval.id },
        data: { status: ApprovalStatus.APPROVED, decidedAt: new Date() }
      });
    }

    const adapter = getProviderAdapter();
    const result = await adapter.bookSlot({
      userId: params.userId,
      providerId: params.providerId,
      serviceId: params.serviceId,
      slotId: params.slotId,
      idempotencyKey: params.idempotencyKey ?? `approval-${approval.id}`,
      notes: params.notes
    });

    await prisma.approvalRequest.update({
      where: { id: approval.id },
      data: {
        status: ApprovalStatus.CONSUMED,
        appointmentId: result.appointmentId
      }
    });

    socketHub.emitToUser(params.userId, 'appointment.created', {
      appointmentId: result.appointmentId,
      bookingReference: result.bookingReference,
      tokenNumber: result.tokenNumber
    });

    await notificationService.dispatchMultiChannel({
      userId: params.userId,
      appointmentId: result.appointmentId,
      title: 'Appointment Confirmed',
      content: `Your booking (${result.bookingReference}) is confirmed${result.tokenNumber ? ` with queue token ${result.tokenNumber}` : ''}.`,
      dedupBase: `appt-confirmed-${result.appointmentId}`
    });

    return result;
  }
}

export const bookingAgent = new BookingAgent();
