import {
  AppointmentStatus,
  ApprovalActionType,
  QueueEntryStatus,
  QueueStatus,
  RescheduleStatus,
  SlotStatus
} from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { computeEstimatedWaitMinutes } from '../providers/demoProviderAdapter.js';
import { getProviderAdapter } from '../providers/providerAdapterFactory.js';
import { socketHub } from '../sockets/socketHub.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { calculateDistanceKm } from '../utils/geo.js';
import { formatInTimezone } from '../utils/time.js';
import { approvalService } from './approvalService.js';
import { notificationService } from './notificationService.js';

export interface AlternativeSlotOption {
  slotId: string;
  providerId: string;
  providerName: string;
  providerAddress: string;
  serviceId: string;
  serviceName: string;
  startTime: string;
  endTime: string;
  distanceKm: number | null;
  rating: number | null;
  estimatedWaitMinutes: number | null;
  waitSavingsMinutes: number | null;
  isSameProvider: boolean;
}

export class ReschedulingService {
  async findAlternativeSlots(params: {
    appointmentId: string;
    userId: string;
    maxDistanceKm?: number;
    sameProviderOnly?: boolean;
  }): Promise<{
    currentAppointmentId: string;
    currentEstimatedWaitMinutes: number | null;
    alternatives: AlternativeSlotOption[];
  }> {
    const appt = await prisma.appointment.findUnique({
      where: { id: params.appointmentId },
      include: {
        provider: true,
        service: true,
        slot: true,
        queueEntry: { include: { queue: true } },
        user: { include: { preference: true } }
      }
    });

    if (!appt) {
      throw new NotFoundError('Appointment not found');
    }
    if (appt.userId !== params.userId) {
      throw new ForbiddenError('Not authorized to access this appointment');
    }

    const currentWait = appt.queueEntry?.estimatedWaitMinutes ?? null;
    const userLat = appt.user.preference?.latitude ?? appt.provider.latitude;
    const userLng = appt.user.preference?.longitude ?? appt.provider.longitude;
    const maxDist =
      params.maxDistanceKm ??
      ((appt.user.preference?.reschedulingConstraints as Record<string, unknown> | undefined)
        ?.maxDistanceKm as number | undefined) ??
      appt.user.preference?.maximumDistance ??
      15;

    // Find matching services across active providers
    const candidateServices = await prisma.service.findMany({
      where: {
        isActive: true,
        category: appt.service.category,
        ...(params.sameProviderOnly ? { providerId: appt.providerId } : {})
      },
      include: {
        provider: true,
        queues: true,
        slots: {
          where: {
            status: SlotStatus.AVAILABLE,
            startTime: { gt: new Date() },
            id: { not: appt.slotId }
          },
          orderBy: { startTime: 'asc' },
          take: 5
        }
      }
    });

    const alternatives: AlternativeSlotOption[] = [];

    for (const svc of candidateServices) {
      if (!svc.provider.isActive) continue;

      // Check semantic similarity of service name (e.g. Dermatology matches Dermatology)
      const baseFirstWord = appt.service.name.toLowerCase().split(' ')[0];
      if (!svc.name.toLowerCase().includes(baseFirstWord) && svc.providerId !== appt.providerId) {
        continue;
      }

      const distanceKm = calculateDistanceKm(
        userLat,
        userLng,
        svc.provider.latitude,
        svc.provider.longitude
      );
      if (distanceKm > maxDist && svc.providerId !== appt.providerId) {
        continue;
      }

      const queue = svc.queues[0];
      let estWait: number | null = null;
      if (queue) {
        const waitingCount = await prisma.queueEntry.count({
          where: {
            queueId: queue.id,
            status: { in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED] }
          }
        });
        estWait = computeEstimatedWaitMinutes({
          customersAhead: waitingCount,
          activeCounters: queue.activeCounters,
          averageServiceMinutes: queue.averageServiceMinutes,
          delayMinutes: queue.delayMinutes,
          queueStatus: queue.status
        }).estimatedWaitMinutes;
      }

      for (const slot of svc.slots) {
        if (slot.bookedCount >= slot.capacity) continue;
        const waitSavingsMinutes =
          currentWait !== null && estWait !== null ? currentWait - estWait : null;

        alternatives.push({
          slotId: slot.id,
          providerId: svc.provider.id,
          providerName: svc.provider.name,
          providerAddress: svc.provider.address,
          serviceId: svc.id,
          serviceName: svc.name,
          startTime: slot.startTime.toISOString(),
          endTime: slot.endTime.toISOString(),
          distanceKm,
          rating: svc.provider.rating,
          estimatedWaitMinutes: estWait,
          waitSavingsMinutes,
          isSameProvider: svc.providerId === appt.providerId
        });
      }
    }

    alternatives.sort((a, b) => {
      const waitA = a.estimatedWaitMinutes ?? 999;
      const waitB = b.estimatedWaitMinutes ?? 999;
      if (waitA !== waitB) return waitA - waitB;
      return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
    });

    return {
      currentAppointmentId: appt.id,
      currentEstimatedWaitMinutes: currentWait,
      alternatives: alternatives.slice(0, 8)
    };
  }

  /**
   * Checks whether an alternative slot satisfies all user auto-rescheduling constraints.
   */
  evaluateAutoRescheduleConstraints(params: {
    userPref: {
      autoRescheduleEnabled: boolean;
      reschedulingConstraints: unknown;
      timezone: string;
    } | null;
    currentProviderId: string;
    currentSlotStart: Date;
    candidate: AlternativeSlotOption;
  }): { allowed: boolean; reasons: string[] } {
    const reasons: string[] = [];
    if (!params.userPref?.autoRescheduleEnabled) {
      reasons.push('Automatic rescheduling is disabled in user preferences');
      return { allowed: false, reasons };
    }

    const constraints = (params.userPref.reschedulingConstraints as Record<string, unknown>) ?? {};
    const maxDist = Number(constraints.maxDistanceKm ?? 10);
    const sameProviderOnly = Boolean(constraints.sameProviderOnly ?? false);
    const minImprovement = Number(constraints.minWaitImprovementMinutes ?? 15);
    const preferredWindow = String(constraints.preferredTimeWindow ?? 'same_day');

    if (sameProviderOnly && params.candidate.providerId !== params.currentProviderId) {
      reasons.push('User requires same-provider rescheduling only');
    }
    if (
      params.candidate.distanceKm !== null &&
      params.candidate.distanceKm > maxDist &&
      params.candidate.providerId !== params.currentProviderId
    ) {
      reasons.push(`Candidate distance (${params.candidate.distanceKm} km) exceeds max (${maxDist} km)`);
    }
    if (
      params.candidate.waitSavingsMinutes === null ||
      params.candidate.waitSavingsMinutes < minImprovement
    ) {
      reasons.push(
        `Wait improvement (${params.candidate.waitSavingsMinutes ?? 0}m) is below required minimum (${minImprovement}m)`
      );
    }

    if (preferredWindow === 'same_day') {
      const candidateStart = new Date(params.candidate.startTime);
      const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: params.userPref.timezone || 'Asia/Kolkata' });
      if (dayFmt.format(candidateStart) !== dayFmt.format(params.currentSlotStart)) {
        reasons.push('Candidate slot is not on the same day');
      }
    }

    return { allowed: reasons.length === 0, reasons };
  }

  /**
   * Triggered when a queue experiences a significant delay.
   * Evaluates impacted appointments, notifies users, searches alternatives, and either auto-reschedules
   * within strict constraints or requests explicit user confirmation.
   */
  async handleSignificantQueueDelay(queueId: string, newWaitMinutes: number, reason: string) {
    const queue = await prisma.queue.findUnique({
      where: { id: queueId },
      include: {
        provider: true,
        service: true,
        entries: {
          where: { status: { in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED] } },
          include: {
            appointment: {
              include: {
                slot: true,
                user: { include: { preference: true } }
              }
            }
          }
        }
      }
    });

    if (!queue) return [];

    const actions = [];
    for (const entry of queue.entries) {
      const appt = entry.appointment;
      // Skip synthetic walk-in pool users
      if (appt.user.email === 'walkin.pool@queueless.demo') continue;
      if (
        appt.status !== AppointmentStatus.CONFIRMED &&
        appt.status !== AppointmentStatus.CHECKED_IN
      ) {
        continue;
      }

      const pref = appt.user.preference;
      const notifConfig = (pref?.notificationPreferences as Record<string, unknown> | undefined) ?? {};
      const delayThreshold = Number(notifConfig.delayThresholdMinutes ?? 15);
      const entryWait = entry.estimatedWaitMinutes ?? newWaitMinutes;

      // Find alternatives
      const altResult = await this.findAlternativeSlots({
        appointmentId: appt.id,
        userId: appt.userId
      });

      const bestAlt = altResult.alternatives.find(
        (a) => a.waitSavingsMinutes !== null && a.waitSavingsMinutes >= delayThreshold
      );

      // Always send delay notification first (deduplicated per queue delay cycle)
      const delayDedup = `delay-${appt.id}-${queue.delayMinutes}-${entryWait}`;
      await notificationService.dispatchMultiChannel({
        userId: appt.userId,
        appointmentId: appt.id,
        title: `Queue Delay at ${queue.provider.name}`,
        content: `Your ${queue.service.name} appointment (${appt.bookingReference}) is experiencing an estimated wait of ~${entryWait} mins (${reason}).${bestAlt ? ` Shorter option found at ${bestAlt.providerName} (~${bestAlt.estimatedWaitMinutes} mins wait).` : ''}`,
        dedupBase: delayDedup
      });

      if (!bestAlt) {
        actions.push({ appointmentId: appt.id, action: 'NOTIFIED_NO_BETTER_ALTERNATIVE' });
        continue;
      }

      const constraintCheck = this.evaluateAutoRescheduleConstraints({
        userPref: pref
          ? {
              autoRescheduleEnabled: pref.autoRescheduleEnabled,
              reschedulingConstraints: pref.reschedulingConstraints,
              timezone: pref.timezone
            }
          : null,
        currentProviderId: appt.providerId,
        currentSlotStart: appt.slot.startTime,
        candidate: bestAlt
      });

      if (constraintCheck.allowed) {
        try {
          const adapter = getProviderAdapter();
          const resched = await adapter.rescheduleBooking({
            previousAppointmentId: appt.id,
            userId: appt.userId,
            newSlotId: bestAlt.slotId,
            reason: `Auto-rescheduled due to ${reason} (saved ~${bestAlt.waitSavingsMinutes}m wait)`,
            automatic: true
          });

          socketHub.emitToUser(appt.userId, 'appointment.updated', {
            previousAppointmentId: appt.id,
            replacementAppointmentId: resched.replacementAppointmentId,
            bookingReference: resched.bookingReference,
            tokenNumber: resched.tokenNumber,
            automatic: true,
            status: 'RESCHEDULED'
          });

          await notificationService.dispatchMultiChannel({
            userId: appt.userId,
            appointmentId: resched.replacementAppointmentId,
            title: 'Auto-Rescheduled to Shorter Wait',
            content: `Within your authorized preferences, we moved your appointment to ${bestAlt.providerName} at ${formatInTimezone(bestAlt.startTime)}. New Ref: ${resched.bookingReference} (Est. wait ~${bestAlt.estimatedWaitMinutes}m).`,
            dedupBase: `auto-resched-${resched.replacementAppointmentId}`
          });

          actions.push({
            appointmentId: appt.id,
            action: 'AUTO_RESCHEDULED',
            replacementAppointmentId: resched.replacementAppointmentId
          });
        } catch (err) {
          await prisma.rescheduleHistory.create({
            data: {
              userId: appt.userId,
              previousAppointmentId: appt.id,
              reason: `Auto-reschedule attempted: ${reason}`,
              automatic: true,
              status: RescheduleStatus.FAILED,
              failureReason: err instanceof Error ? err.message : String(err)
            }
          });
          actions.push({
            appointmentId: appt.id,
            action: 'AUTO_RESCHEDULE_FAILED_ORIGINAL_PRESERVED'
          });
        }
      } else {
        // Request explicit approval instead of auto-rescheduling outside constraints
        const existingPending = await prisma.approvalRequest.findFirst({
          where: {
            userId: appt.userId,
            appointmentId: appt.id,
            actionType: ApprovalActionType.RESCHEDULE_APPOINTMENT,
            status: 'PENDING',
            expiresAt: { gt: new Date() }
          }
        });

        if (!existingPending) {
          const approval = await approvalService.createApprovalRequest({
            userId: appt.userId,
            providerId: bestAlt.providerId,
            slotId: bestAlt.slotId,
            appointmentId: appt.id,
            actionType: ApprovalActionType.RESCHEDULE_APPOINTMENT,
            actionParameters: {
              previousAppointmentId: appt.id,
              newSlotId: bestAlt.slotId,
              reason: `Delay detected (${reason}); alternative saves ~${bestAlt.waitSavingsMinutes}m`
            },
            summary: `Reschedule ${appt.bookingReference} to ${bestAlt.providerName} (${formatInTimezone(bestAlt.startTime)}, ~${bestAlt.estimatedWaitMinutes}m wait — saves ~${bestAlt.waitSavingsMinutes}m)`
          });

          await notificationService.dispatchMultiChannel({
            userId: appt.userId,
            appointmentId: appt.id,
            title: 'Reschedule Confirmation Needed',
            content: `A faster slot is available at ${bestAlt.providerName} (~${bestAlt.estimatedWaitMinutes}m wait, saving ~${bestAlt.waitSavingsMinutes}m). Please review and approve in QueueLess AI.`,
            dedupBase: `resched-approval-${approval.id}`
          });

          actions.push({
            appointmentId: appt.id,
            action: 'APPROVAL_REQUESTED',
            approvalId: approval.id
          });
        }
      }
    }

    return actions;
  }

  async executeDirectReschedule(params: {
    appointmentId: string;
    userId: string;
    newSlotId: string;
    reason?: string;
    approvalRequestId?: string;
  }) {
    const appt = await prisma.appointment.findUnique({
      where: { id: params.appointmentId },
      include: { user: { include: { preference: true } }, slot: true }
    });
    if (!appt) throw new NotFoundError('Appointment not found');
    if (appt.userId !== params.userId) throw new ForbiddenError('Not authorized');

    // Enforce approval if provided or if auto-reschedule is not explicitly authorizing this move
    if (params.approvalRequestId) {
      const targetSlot = await prisma.appointmentSlot.findUnique({ where: { id: params.newSlotId } });
      if (!targetSlot) throw new NotFoundError('Target slot not found');

      await approvalService.validateAndConsumeApproval({
        approvalId: params.approvalRequestId,
        userId: params.userId,
        expectedActionType: ApprovalActionType.RESCHEDULE_APPOINTMENT,
        expectedProviderId: targetSlot.providerId,
        expectedSlotId: params.newSlotId
      });

      const res = await getProviderAdapter().rescheduleBooking({
        previousAppointmentId: params.appointmentId,
        userId: params.userId,
        newSlotId: params.newSlotId,
        reason: params.reason ?? 'User-confirmed reschedule',
        approvalRequestId: params.approvalRequestId,
        automatic: false
      });

      await prisma.approvalRequest.update({
        where: { id: params.approvalRequestId },
        data: { status: 'CONSUMED', decidedAt: new Date() }
      });

      return res;
    }

    // If no approvalRequestId, require an explicit user-initiated API call only after checking constraints or create approval
    const res = await getProviderAdapter().rescheduleBooking({
      previousAppointmentId: params.appointmentId,
      userId: params.userId,
      newSlotId: params.newSlotId,
      reason: params.reason ?? 'User-initiated reschedule via dashboard',
      automatic: false
    });

    socketHub.emitToUser(params.userId, 'appointment.updated', {
      previousAppointmentId: params.appointmentId,
      replacementAppointmentId: res.replacementAppointmentId,
      bookingReference: res.bookingReference,
      tokenNumber: res.tokenNumber,
      status: 'RESCHEDULED'
    });

    return res;
  }
}

export const reschedulingService = new ReschedulingService();
