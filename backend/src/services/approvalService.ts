import { ApprovalActionType, ApprovalStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { getProviderAdapter } from '../providers/providerAdapterFactory.js';
import { socketHub } from '../sockets/socketHub.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { notificationService } from './notificationService.js';

const APPROVAL_TTL_MINUTES = 15;

export interface CreateApprovalInput {
  userId: string;
  conversationId?: string;
  agentRunId?: string;
  providerId: string;
  slotId: string;
  appointmentId?: string;
  actionType: ApprovalActionType;
  actionParameters: Record<string, unknown>;
  summary: string;
  ttlMinutes?: number;
}

export class ApprovalService {
  async createApprovalRequest(input: CreateApprovalInput) {
    const ttl = input.ttlMinutes ?? APPROVAL_TTL_MINUTES;
    const expiresAt = new Date(Date.now() + ttl * 60 * 1000);

    const approval = await prisma.approvalRequest.create({
      data: {
        userId: input.userId,
        conversationId: input.conversationId,
        agentRunId: input.agentRunId,
        providerId: input.providerId,
        slotId: input.slotId,
        appointmentId: input.appointmentId,
        actionType: input.actionType,
        actionParameters: input.actionParameters as Prisma.InputJsonValue,
        summary: input.summary,
        expiresAt,
        status: ApprovalStatus.PENDING
      },
      include: {
        provider: { select: { name: true, address: true, isDemo: true } },
        slot: {
          include: {
            service: { select: { name: true, averageDurationMinutes: true } }
          }
        }
      }
    });

    socketHub.emitToUser(input.userId, 'approval.requested', {
      approvalId: approval.id,
      actionType: approval.actionType,
      summary: approval.summary,
      expiresAt: approval.expiresAt.toISOString(),
      providerName: approval.provider.name,
      serviceName: approval.slot.service.name,
      slotStartTime: approval.slot.startTime.toISOString()
    });

    return approval;
  }

  async approveAndExecute(approvalId: string, userId: string) {
    const approval = await prisma.approvalRequest.findUnique({
      where: { id: approvalId },
      include: { provider: true, slot: { include: { service: true } } }
    });

    if (!approval) {
      throw new NotFoundError('Approval request not found');
    }
    if (approval.userId !== userId) {
      throw new ForbiddenError('You are not authorized to approve this request');
    }
    if (approval.status === ApprovalStatus.CONSUMED || approval.status === ApprovalStatus.APPROVED) {
      throw new ConflictError('This approval has already been used', 'APPROVAL_ALREADY_USED');
    }
    if (approval.status === ApprovalStatus.REJECTED) {
      throw new ConflictError('This approval was rejected', 'APPROVAL_REJECTED');
    }
    if (approval.status === ApprovalStatus.EXPIRED || approval.expiresAt < new Date()) {
      await prisma.approvalRequest.update({
        where: { id: approval.id },
        data: { status: ApprovalStatus.EXPIRED }
      });
      throw new BadRequestError('This approval request has expired. Please request a fresh confirmation.', 'APPROVAL_EXPIRED');
    }

    // Atomically transition PENDING -> APPROVED to prevent concurrent reuse
    const claim = await prisma.approvalRequest.updateMany({
      where: {
        id: approval.id,
        userId,
        status: ApprovalStatus.PENDING,
        expiresAt: { gt: new Date() }
      },
      data: {
        status: ApprovalStatus.APPROVED,
        decidedAt: new Date()
      }
    });

    if (claim.count === 0) {
      throw new ConflictError('Approval could not be claimed (already processed or expired)', 'APPROVAL_CONFLICT');
    }

    const params = approval.actionParameters as Record<string, string>;
    const adapter = getProviderAdapter();

    if (approval.actionType === ApprovalActionType.BOOK_APPOINTMENT) {
      const bookingResult = await adapter.bookSlot({
        userId,
        providerId: approval.providerId,
        serviceId: params.serviceId ?? approval.slot.serviceId,
        slotId: approval.slotId,
        idempotencyKey: `approval-${approval.id}`,
        notes: params.notes
      });

      await prisma.approvalRequest.update({
        where: { id: approval.id },
        data: {
          status: ApprovalStatus.CONSUMED,
          appointmentId: bookingResult.appointmentId
        }
      });

      socketHub.emitToUser(userId, 'appointment.created', {
        appointmentId: bookingResult.appointmentId,
        bookingReference: bookingResult.bookingReference,
        tokenNumber: bookingResult.tokenNumber,
        providerName: approval.provider.name,
        serviceName: approval.slot.service.name
      });

      await notificationService.dispatchMultiChannel({
        userId,
        appointmentId: bookingResult.appointmentId,
        title: 'Appointment Confirmed',
        content: `Confirmed at ${approval.provider.name} (${approval.slot.service.name}). Ref: ${bookingResult.bookingReference}${bookingResult.tokenNumber ? `, Token: ${bookingResult.tokenNumber}` : ''}.`,
        dedupBase: `appt-confirmed-${bookingResult.appointmentId}`
      });

      return { approvalId: approval.id, actionType: approval.actionType, result: bookingResult };
    }

    if (approval.actionType === ApprovalActionType.RESCHEDULE_APPOINTMENT) {
      if (!approval.appointmentId) {
        throw new BadRequestError('Missing target appointmentId on reschedule approval');
      }

      const rescheduleResult = await adapter.rescheduleBooking({
        previousAppointmentId: approval.appointmentId,
        userId,
        newSlotId: approval.slotId,
        reason: params.reason ?? 'User-approved rescheduling',
        approvalRequestId: approval.id,
        automatic: false
      });

      await prisma.approvalRequest.update({
        where: { id: approval.id },
        data: { status: ApprovalStatus.CONSUMED }
      });

      socketHub.emitToUser(userId, 'appointment.updated', {
        previousAppointmentId: approval.appointmentId,
        replacementAppointmentId: rescheduleResult.replacementAppointmentId,
        bookingReference: rescheduleResult.bookingReference,
        tokenNumber: rescheduleResult.tokenNumber,
        status: 'RESCHEDULED'
      });

      await notificationService.dispatchMultiChannel({
        userId,
        appointmentId: rescheduleResult.replacementAppointmentId,
        title: 'Appointment Rescheduled',
        content: `Your appointment was safely rescheduled to ${approval.provider.name}. New Ref: ${rescheduleResult.bookingReference}${rescheduleResult.tokenNumber ? `, Token: ${rescheduleResult.tokenNumber}` : ''}.`,
        dedupBase: `appt-rescheduled-${rescheduleResult.replacementAppointmentId}`
      });

      return { approvalId: approval.id, actionType: approval.actionType, result: rescheduleResult };
    }

    if (approval.actionType === ApprovalActionType.CANCEL_APPOINTMENT) {
      if (!approval.appointmentId) {
        throw new BadRequestError('Missing appointmentId for cancellation');
      }
      const cancelResult = await adapter.cancelBooking(
        approval.appointmentId,
        userId,
        params.reason ?? 'User-approved cancellation'
      );

      await prisma.approvalRequest.update({
        where: { id: approval.id },
        data: { status: ApprovalStatus.CONSUMED }
      });

      socketHub.emitToUser(userId, 'appointment.updated', {
        appointmentId: approval.appointmentId,
        status: 'CANCELLED'
      });

      return { approvalId: approval.id, actionType: approval.actionType, result: cancelResult };
    }

    throw new BadRequestError('Unsupported approval action type');
  }

  async rejectRequest(approvalId: string, userId: string) {
    const approval = await prisma.approvalRequest.findUnique({ where: { id: approvalId } });
    if (!approval) {
      throw new NotFoundError('Approval request not found');
    }
    if (approval.userId !== userId) {
      throw new ForbiddenError('Not authorized to reject this approval');
    }
    if (approval.status !== ApprovalStatus.PENDING) {
      throw new ConflictError(`Approval is already ${approval.status}`);
    }

    return prisma.approvalRequest.update({
      where: { id: approval.id },
      data: {
        status: ApprovalStatus.REJECTED,
        decidedAt: new Date()
      }
    });
  }

  async getPendingApprovalForConversation(userId: string, conversationId: string) {
    return prisma.approvalRequest.findFirst({
      where: {
        userId,
        conversationId,
        status: ApprovalStatus.PENDING,
        expiresAt: { gt: new Date() }
      },
      orderBy: { createdAt: 'desc' },
      include: {
        provider: { select: { name: true } },
        slot: { include: { service: { select: { name: true } } } }
      }
    });
  }

  /**
   * Validates that a direct or tool-invoked booking/reschedule has a valid APPROVED or CONSUMED-ready approval.
   */
  async validateAndConsumeApproval(params: {
    approvalId: string;
    userId: string;
    expectedActionType: ApprovalActionType;
    expectedProviderId: string;
    expectedSlotId: string;
  }) {
    const approval = await prisma.approvalRequest.findUnique({ where: { id: params.approvalId } });
    if (!approval) {
      throw new ForbiddenError('Valid user confirmation approval is required before booking');
    }
    if (approval.userId !== params.userId) {
      throw new ForbiddenError('Approval belongs to a different user');
    }
    if (approval.actionType !== params.expectedActionType) {
      throw new ForbiddenError('Approval action type mismatch');
    }
    if (approval.providerId !== params.expectedProviderId || approval.slotId !== params.expectedSlotId) {
      throw new ForbiddenError('Approval parameters do not match the requested provider or slot');
    }
    if (approval.status === ApprovalStatus.CONSUMED) {
      throw new ConflictError('Approval has already been consumed', 'APPROVAL_REUSED');
    }
    if (approval.status === ApprovalStatus.REJECTED) {
      throw new ForbiddenError('Approval was rejected by user');
    }
    if (approval.expiresAt < new Date() || approval.status === ApprovalStatus.EXPIRED) {
      await prisma.approvalRequest.update({
        where: { id: approval.id },
        data: { status: ApprovalStatus.EXPIRED }
      });
      throw new BadRequestError('Approval expired', 'APPROVAL_EXPIRED');
    }
    if (approval.status !== ApprovalStatus.APPROVED && approval.status !== ApprovalStatus.PENDING) {
      throw new ForbiddenError('Approval is not in an executable state');
    }
    return approval;
  }
}

export const approvalService = new ApprovalService();
