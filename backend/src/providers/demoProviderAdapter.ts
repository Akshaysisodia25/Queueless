import {
  AppointmentStatus,
  IntegrationType,
  ProviderCategory,
  QueueEntryStatus,
  QueueStatus,
  RescheduleStatus,
  SlotStatus
} from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import { calculateDistanceKm } from '../utils/geo.js';
import { generateBookingReference, sanitizeExternalText } from '../utils/sanitizer.js';
import {
  AvailableSlotInfo,
  BookingInput,
  BookingResult,
  DiscoveredProvider,
  DiscoveryQuery,
  ProviderAdapter,
  QueueStatusInfo
} from './types.js';

export function computeEstimatedWaitMinutes(params: {
  customersAhead: number;
  activeCounters: number;
  averageServiceMinutes: number;
  delayMinutes?: number;
  queueStatus?: QueueStatus;
}): { estimatedWaitMinutes: number | null; note: string } {
  if (params.queueStatus === QueueStatus.CLOSED || params.queueStatus === QueueStatus.PAUSED) {
    return {
      estimatedWaitMinutes: null,
      note: `Queue is currently ${params.queueStatus.toLowerCase()}. Wait time unavailable.`
    };
  }
  if (params.activeCounters <= 0) {
    return {
      estimatedWaitMinutes: null,
      note: 'No service counters are currently active. Waiting time is unavailable.'
    };
  }
  const baseWait =
    Math.ceil(Math.max(0, params.customersAhead) / params.activeCounters) *
    params.averageServiceMinutes;
  const total = Math.round(baseWait + (params.delayMinutes ?? 0));
  return {
    estimatedWaitMinutes: total,
    note: `Estimated using ceil(${params.customersAhead} ahead / ${params.activeCounters} active counters) × ${params.averageServiceMinutes}m${params.delayMinutes ? ` + ${params.delayMinutes}m delay` : ''}. Not a guaranteed service time.`
  };
}

export class DemoProviderAdapter implements ProviderAdapter {
  async discoverProviders(query: DiscoveryQuery): Promise<DiscoveredProvider[]> {
    const providers = await prisma.provider.findMany({
      where: {
        isActive: true,
        ...(query.category ? { category: query.category } : {})
      },
      include: {
        services: { where: { isActive: true } },
        integrations: { where: { isActive: true } }
      }
    });

    const GENERIC_QUERY_WORDS = new Set([
      'clinic',
      'hospital',
      'centre',
      'center',
      'service',
      'appointment',
      'near',
      'today',
      'tomorrow',
      'morning',
      'bengaluru',
      'bangalore',
      'branch',
      'office',
      'with',
      'minimum',
      'waiting',
      'time',
      'find',
      'book',
      'need',
      'visit'
    ]);

    const rawTerms = (query.query ?? '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 2);
    const specificTerms = rawTerms.filter((t) => !GENERIC_QUERY_WORDS.has(t));
    const searchTerms = specificTerms.length > 0 ? specificTerms : rawTerms;

    const mapped: DiscoveredProvider[] = providers.map((p) => {
      const distanceKm =
        query.latitude !== undefined && query.longitude !== undefined
          ? calculateDistanceKm(query.latitude, query.longitude, p.latitude, p.longitude)
          : null;

      const integrationCaps = (p.integrations[0]?.capabilities as Record<string, boolean> | undefined) ?? {
        supportsAvailability: p.integrationType !== IntegrationType.GOOGLE_PLACES_ONLY,
        supportsBooking: p.integrationType !== IntegrationType.GOOGLE_PLACES_ONLY,
        supportsQueue: p.integrationType !== IntegrationType.GOOGLE_PLACES_ONLY,
        supportsReschedule: p.integrationType !== IntegrationType.GOOGLE_PLACES_ONLY
      };

      return {
        id: p.id,
        name: sanitizeExternalText(p.name, 150),
        category: p.category,
        description: sanitizeExternalText(p.description, 300),
        address: sanitizeExternalText(p.address, 250),
        city: p.city,
        latitude: p.latitude,
        longitude: p.longitude,
        distanceKm,
        rating: p.rating,
        operatingHours: (p.operatingHours as Record<string, string>) ?? {},
        integrationType: p.integrationType,
        externalProviderId: p.externalProviderId,
        isDemo: p.isDemo,
        capabilities: {
          supportsAvailability: Boolean(integrationCaps.supportsAvailability),
          supportsBooking: Boolean(integrationCaps.supportsBooking),
          supportsQueue: Boolean(integrationCaps.supportsQueue),
          supportsReschedule: Boolean(integrationCaps.supportsReschedule)
        },
        services: p.services.map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category,
          averageDurationMinutes: s.averageDurationMinutes
        }))
      };
    });

    const scored = mapped
      .map((p) => {
        if (query.maxDistanceKm && p.distanceKm !== null && p.distanceKm > query.maxDistanceKm) {
          return null;
        }
        if (searchTerms.length === 0) return { provider: p, relevance: 1 };
        const haystack = `${p.name} ${p.description} ${p.address} ${p.category} ${p.services
          .map((s) => s.name)
          .join(' ')}`.toLowerCase();
        const matches = searchTerms.filter((term) => {
          const stem = term.length > 6 ? term.slice(0, 6) : term;
          return haystack.includes(term) || haystack.includes(stem);
        }).length;
        if (matches === 0) return null;
        return { provider: p, relevance: matches };
      })
      .filter((item): item is { provider: DiscoveredProvider; relevance: number } => item !== null);

    scored.sort((a, b) => {
      if (b.relevance !== a.relevance) return b.relevance - a.relevance;
      if (a.provider.distanceKm !== null && b.provider.distanceKm !== null) {
        return a.provider.distanceKm - b.provider.distanceKm;
      }
      return (b.provider.rating ?? 0) - (a.provider.rating ?? 0);
    });

    return scored.slice(0, query.limit ?? 10).map((s) => s.provider);
  }

  async getProviderDetails(providerId: string): Promise<DiscoveredProvider | null> {
    const p = await prisma.provider.findUnique({
      where: { id: providerId },
      include: {
        services: { where: { isActive: true } },
        integrations: { where: { isActive: true } }
      }
    });
    if (!p) return null;

    const integrationCaps = (p.integrations[0]?.capabilities as Record<string, boolean> | undefined) ?? {
      supportsAvailability: true,
      supportsBooking: true,
      supportsQueue: true,
      supportsReschedule: true
    };

    return {
      id: p.id,
      name: sanitizeExternalText(p.name, 150),
      category: p.category,
      description: sanitizeExternalText(p.description, 300),
      address: sanitizeExternalText(p.address, 250),
      city: p.city,
      latitude: p.latitude,
      longitude: p.longitude,
      distanceKm: null,
      rating: p.rating,
      operatingHours: (p.operatingHours as Record<string, string>) ?? {},
      integrationType: p.integrationType,
      externalProviderId: p.externalProviderId,
      isDemo: p.isDemo,
      capabilities: {
        supportsAvailability: Boolean(integrationCaps.supportsAvailability),
        supportsBooking: Boolean(integrationCaps.supportsBooking),
        supportsQueue: Boolean(integrationCaps.supportsQueue),
        supportsReschedule: Boolean(integrationCaps.supportsReschedule)
      },
      services: p.services.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        averageDurationMinutes: s.averageDurationMinutes
      }))
    };
  }

  async getAvailableSlots(
    providerId: string,
    serviceId?: string,
    dateFrom = new Date(),
    dateTo?: Date
  ): Promise<{ supported: boolean; reason?: string; slots: AvailableSlotInfo[] }> {
    const provider = await prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) {
      throw new NotFoundError('Provider not found');
    }

    if (provider.integrationType === IntegrationType.GOOGLE_PLACES_ONLY) {
      return {
        supported: false,
        reason: 'This provider was discovered via Google Places and does not support live appointment availability.',
        slots: []
      };
    }

    const slots = await prisma.appointmentSlot.findMany({
      where: {
        providerId,
        ...(serviceId ? { serviceId } : {}),
        status: SlotStatus.AVAILABLE,
        startTime: {
          gte: dateFrom,
          ...(dateTo ? { lte: dateTo } : {})
        }
      },
      include: { service: true },
      orderBy: { startTime: 'asc' },
      take: 25
    });

    const available = slots
      .filter((s) => s.bookedCount < s.capacity)
      .map((s) => ({
        slotId: s.id,
        providerId: s.providerId,
        serviceId: s.serviceId,
        serviceName: s.service.name,
        startTime: s.startTime.toISOString(),
        endTime: s.endTime.toISOString(),
        remainingCapacity: s.capacity - s.bookedCount,
        capacity: s.capacity,
        status: s.status
      }));

    return { supported: true, slots: available };
  }

  async getQueueStatus(providerId: string, serviceId?: string): Promise<QueueStatusInfo> {
    const queue = await prisma.queue.findFirst({
      where: {
        providerId,
        ...(serviceId ? { serviceId } : {})
      },
      include: {
        entries: {
          where: {
            status: { in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED, QueueEntryStatus.SERVING] }
          }
        }
      }
    });

    if (!queue) {
      return {
        queueId: null,
        providerId,
        serviceId: serviceId ?? '',
        available: false,
        status: 'UNAVAILABLE',
        activeCounters: 0,
        customersWaiting: 0,
        customersServing: 0,
        averageServiceMinutes: 0,
        delayMinutes: 0,
        estimatedWaitMinutes: null,
        estimatedAt: new Date().toISOString(),
        isEstimate: true,
        note: 'No live queue configured for this provider/service.'
      };
    }

    const waitingCount = queue.entries.filter(
      (e) => e.status === QueueEntryStatus.WAITING || e.status === QueueEntryStatus.CALLED
    ).length;
    const servingCount = queue.entries.filter((e) => e.status === QueueEntryStatus.SERVING).length;

    const { estimatedWaitMinutes, note } = computeEstimatedWaitMinutes({
      customersAhead: waitingCount,
      activeCounters: queue.activeCounters,
      averageServiceMinutes: queue.averageServiceMinutes,
      delayMinutes: queue.delayMinutes,
      queueStatus: queue.status
    });

    return {
      queueId: queue.id,
      providerId: queue.providerId,
      serviceId: queue.serviceId,
      available: true,
      status: queue.status,
      activeCounters: queue.activeCounters,
      customersWaiting: waitingCount,
      customersServing: servingCount,
      averageServiceMinutes: Math.round(queue.averageServiceMinutes * 10) / 10,
      delayMinutes: queue.delayMinutes,
      estimatedWaitMinutes,
      estimatedAt: new Date().toISOString(),
      isEstimate: true,
      note
    };
  }

  async bookSlot(input: BookingInput): Promise<BookingResult> {
    // Check idempotency outside or inside transaction first
    const existingByIdem = await prisma.appointment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { queueEntry: true }
    });
    if (existingByIdem) {
      return {
        appointmentId: existingByIdem.id,
        bookingReference: existingByIdem.bookingReference,
        externalBookingId: existingByIdem.externalBookingId,
        tokenNumber: existingByIdem.queueEntry?.tokenNumber ?? null,
        queuePosition: existingByIdem.queueEntry?.position ?? null,
        estimatedWaitMinutes: existingByIdem.queueEntry?.estimatedWaitMinutes ?? null,
        status: existingByIdem.status,
        alreadyExisted: true
      };
    }

    return prisma.$transaction(async (tx) => {
      // Re-check idempotency inside transaction
      const duplicate = await tx.appointment.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { queueEntry: true }
      });
      if (duplicate) {
        return {
          appointmentId: duplicate.id,
          bookingReference: duplicate.bookingReference,
          externalBookingId: duplicate.externalBookingId,
          tokenNumber: duplicate.queueEntry?.tokenNumber ?? null,
          queuePosition: duplicate.queueEntry?.position ?? null,
          estimatedWaitMinutes: duplicate.queueEntry?.estimatedWaitMinutes ?? null,
          status: duplicate.status,
          alreadyExisted: true
        };
      }

      const provider = await tx.provider.findUnique({ where: { id: input.providerId } });
      if (!provider || !provider.isActive) {
        throw new NotFoundError('Provider is not available');
      }
      if (provider.integrationType === IntegrationType.GOOGLE_PLACES_ONLY) {
        throw new BadRequestError(
          'This external provider does not support direct booking integration',
          'BOOKING_UNSUPPORTED'
        );
      }

      // Lock the slot row for concurrent booking safety
      const slotRows = await tx.$queryRaw<
        Array<{ id: string; capacity: number; bookedCount: number; status: SlotStatus; startTime: Date }>
      >`
        SELECT id, capacity, "bookedCount", status, "startTime"
        FROM "AppointmentSlot"
        WHERE id = ${input.slotId} AND "providerId" = ${input.providerId} AND "serviceId" = ${input.serviceId}
        FOR UPDATE
      `;

      const slot = slotRows[0];
      if (!slot) {
        throw new NotFoundError('Appointment slot not found for this provider and service');
      }
      if (slot.status !== SlotStatus.AVAILABLE || slot.bookedCount >= slot.capacity) {
        throw new ConflictError('Selected appointment slot is no longer available', 'SLOT_FULL');
      }
      if (slot.startTime < new Date()) {
        throw new BadRequestError('Cannot book a slot in the past', 'SLOT_EXPIRED');
      }

      // Prevent the same user from booking the exact same slot twice
      const sameUserSameSlot = await tx.appointment.findFirst({
        where: {
          userId: input.userId,
          slotId: input.slotId,
          status: { in: [AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN, AppointmentStatus.IN_SERVICE] }
        }
      });
      if (sameUserSameSlot) {
        throw new ConflictError('You already have an active booking for this slot', 'DUPLICATE_SLOT_BOOKING');
      }

      const nextBooked = slot.bookedCount + 1;
      await tx.appointmentSlot.update({
        where: { id: slot.id },
        data: {
          bookedCount: nextBooked,
          status: nextBooked >= slot.capacity ? SlotStatus.FULL : SlotStatus.AVAILABLE,
          version: { increment: 1 }
        }
      });

      const bookingReference = generateBookingReference();
      const appointment = await tx.appointment.create({
        data: {
          userId: input.userId,
          providerId: input.providerId,
          serviceId: input.serviceId,
          slotId: input.slotId,
          bookingReference,
          status: AppointmentStatus.CONFIRMED,
          idempotencyKey: input.idempotencyKey,
          notes: input.notes
        }
      });

      // Attach to Queue if one exists for provider + service
      let tokenNumber: string | null = null;
      let queuePosition: number | null = null;
      let estimatedWaitMinutes: number | null = null;

      const queue = await tx.queue.findUnique({
        where: {
          providerId_serviceId: {
            providerId: input.providerId,
            serviceId: input.serviceId
          }
        }
      });

      if (queue) {
        const activeEntries = await tx.queueEntry.count({
          where: {
            queueId: queue.id,
            status: { in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED, QueueEntryStatus.SERVING] }
          }
        });
        const totalEver = await tx.queueEntry.count({ where: { queueId: queue.id } });
        tokenNumber = `QL-${totalEver + 101}`;
        queuePosition = activeEntries + 1;
        const est = computeEstimatedWaitMinutes({
          customersAhead: activeEntries,
          activeCounters: queue.activeCounters,
          averageServiceMinutes: queue.averageServiceMinutes,
          delayMinutes: queue.delayMinutes,
          queueStatus: queue.status
        });
        estimatedWaitMinutes = est.estimatedWaitMinutes;

        await tx.queueEntry.create({
          data: {
            queueId: queue.id,
            appointmentId: appointment.id,
            tokenNumber,
            status: QueueEntryStatus.WAITING,
            position: queuePosition,
            estimatedWaitMinutes
          }
        });

        await tx.queueEvent.create({
          data: {
            queueId: queue.id,
            eventType: 'CUSTOMER_JOINED',
            updatedWaitMinutes: estimatedWaitMinutes,
            customersAhead: activeEntries,
            activeCounters: queue.activeCounters,
            reason: `Appointment ${bookingReference} joined queue with token ${tokenNumber}`
          }
        });
      }

      await tx.outboxEvent.create({
        data: {
          eventType: 'appointment.created',
          aggregateType: 'Appointment',
          aggregateId: appointment.id,
          payload: {
            appointmentId: appointment.id,
            userId: input.userId,
            providerId: input.providerId,
            bookingReference,
            tokenNumber
          }
        }
      });

      return {
        appointmentId: appointment.id,
        bookingReference,
        externalBookingId: null,
        tokenNumber,
        queuePosition,
        estimatedWaitMinutes,
        status: appointment.status,
        alreadyExisted: false
      };
    });
  }

  async cancelBooking(
    appointmentId: string,
    userId: string,
    reason = 'Cancelled by user'
  ): Promise<{ cancelled: boolean }> {
    return prisma.$transaction(async (tx) => {
      const appt = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: { queueEntry: true }
      });
      if (!appt) {
        throw new NotFoundError('Appointment not found');
      }
      if (appt.userId !== userId) {
        throw new BadRequestError('Cannot cancel another user appointment');
      }
      if (
        appt.status === AppointmentStatus.CANCELLED ||
        appt.status === AppointmentStatus.COMPLETED ||
        appt.status === AppointmentStatus.RESCHEDULED
      ) {
        throw new BadRequestError(`Appointment is already ${appt.status.toLowerCase()}`);
      }

      await tx.appointment.update({
        where: { id: appointmentId },
        data: {
          status: AppointmentStatus.CANCELLED,
          notes: reason
        }
      });

      await tx.appointmentSlot.update({
        where: { id: appt.slotId },
        data: {
          bookedCount: { decrement: 1 },
          status: SlotStatus.AVAILABLE
        }
      });

      if (appt.queueEntry) {
        await tx.queueEntry.update({
          where: { id: appt.queueEntry.id },
          data: { status: QueueEntryStatus.CANCELLED }
        });
      }

      await tx.outboxEvent.create({
        data: {
          eventType: 'appointment.cancelled',
          aggregateType: 'Appointment',
          aggregateId: appointmentId,
          payload: { appointmentId, userId, reason }
        }
      });

      return { cancelled: true };
    });
  }

  async rescheduleBooking(input: {
    previousAppointmentId: string;
    userId: string;
    newSlotId: string;
    reason?: string;
    approvalRequestId?: string;
    automatic?: boolean;
  }): Promise<{
    rescheduled: boolean;
    replacementAppointmentId: string;
    bookingReference: string;
    tokenNumber: string | null;
  }> {
    // CRITICAL SAFETY RULE: Never cancel existing appointment before securing replacement!
    return prisma.$transaction(async (tx) => {
      const prev = await tx.appointment.findUnique({
        where: { id: input.previousAppointmentId },
        include: { queueEntry: true }
      });

      if (!prev) {
        throw new NotFoundError('Original appointment not found');
      }
      if (prev.userId !== input.userId) {
        throw new BadRequestError('You do not own this appointment');
      }
      if (
        prev.status === AppointmentStatus.CANCELLED ||
        prev.status === AppointmentStatus.COMPLETED ||
        prev.status === AppointmentStatus.RESCHEDULED
      ) {
        throw new ConflictError(`Cannot reschedule appointment in ${prev.status} state`);
      }

      // 1. Lock and reserve replacement slot FIRST
      const slotRows = await tx.$queryRaw<
        Array<{
          id: string;
          providerId: string;
          serviceId: string;
          capacity: number;
          bookedCount: number;
          status: SlotStatus;
          startTime: Date;
        }>
      >`
        SELECT id, "providerId", "serviceId", capacity, "bookedCount", status, "startTime"
        FROM "AppointmentSlot"
        WHERE id = ${input.newSlotId}
        FOR UPDATE
      `;

      const newSlot = slotRows[0];
      if (!newSlot) {
        throw new NotFoundError('Replacement appointment slot not found');
      }
      if (newSlot.status !== SlotStatus.AVAILABLE || newSlot.bookedCount >= newSlot.capacity) {
        throw new ConflictError('Replacement slot is unavailable or full', 'REPLACEMENT_SLOT_FULL');
      }
      if (newSlot.startTime < new Date()) {
        throw new BadRequestError('Replacement slot is in the past');
      }

      // Increment new slot
      const nextBooked = newSlot.bookedCount + 1;
      await tx.appointmentSlot.update({
        where: { id: newSlot.id },
        data: {
          bookedCount: nextBooked,
          status: nextBooked >= newSlot.capacity ? SlotStatus.FULL : SlotStatus.AVAILABLE,
          version: { increment: 1 }
        }
      });

      // Create replacement appointment BEFORE cancelling old one
      const bookingReference = generateBookingReference('QLR');
      const replacement = await tx.appointment.create({
        data: {
          userId: input.userId,
          providerId: newSlot.providerId,
          serviceId: newSlot.serviceId,
          slotId: newSlot.id,
          bookingReference,
          status: AppointmentStatus.CONFIRMED,
          idempotencyKey: `resched-${prev.id}-${newSlot.id}-${Date.now()}`,
          notes: input.reason ?? `Rescheduled from ${prev.bookingReference}`
        }
      });

      // Attach to new queue
      let tokenNumber: string | null = null;
      const newQueue = await tx.queue.findUnique({
        where: {
          providerId_serviceId: {
            providerId: newSlot.providerId,
            serviceId: newSlot.serviceId
          }
        }
      });

      if (newQueue) {
        const activeEntries = await tx.queueEntry.count({
          where: {
            queueId: newQueue.id,
            status: { in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED, QueueEntryStatus.SERVING] }
          }
        });
        const totalEver = await tx.queueEntry.count({ where: { queueId: newQueue.id } });
        tokenNumber = `QL-${totalEver + 101}`;
        const est = computeEstimatedWaitMinutes({
          customersAhead: activeEntries,
          activeCounters: newQueue.activeCounters,
          averageServiceMinutes: newQueue.averageServiceMinutes,
          delayMinutes: newQueue.delayMinutes,
          queueStatus: newQueue.status
        });

        await tx.queueEntry.create({
          data: {
            queueId: newQueue.id,
            appointmentId: replacement.id,
            tokenNumber,
            status: QueueEntryStatus.WAITING,
            position: activeEntries + 1,
            estimatedWaitMinutes: est.estimatedWaitMinutes
          }
        });
      }

      // 2. Only now mark previous appointment as RESCHEDULED and release previous slot
      await tx.appointment.update({
        where: { id: prev.id },
        data: { status: AppointmentStatus.RESCHEDULED }
      });

      await tx.appointmentSlot.update({
        where: { id: prev.slotId },
        data: {
          bookedCount: { decrement: 1 },
          status: SlotStatus.AVAILABLE
        }
      });

      if (prev.queueEntry) {
        await tx.queueEntry.update({
          where: { id: prev.queueEntry.id },
          data: { status: QueueEntryStatus.CANCELLED }
        });
      }

      await tx.rescheduleHistory.create({
        data: {
          userId: input.userId,
          previousAppointmentId: prev.id,
          replacementAppointmentId: replacement.id,
          reason: input.reason ?? 'Queue delay optimization',
          approvalRequestId: input.approvalRequestId ?? null,
          automatic: Boolean(input.automatic),
          status: RescheduleStatus.COMPLETED
        }
      });

      await tx.outboxEvent.create({
        data: {
          eventType: 'appointment.rescheduled',
          aggregateType: 'Appointment',
          aggregateId: replacement.id,
          payload: {
            previousAppointmentId: prev.id,
            replacementAppointmentId: replacement.id,
            userId: input.userId,
            bookingReference,
            tokenNumber,
            automatic: Boolean(input.automatic)
          }
        }
      });

      return {
        rescheduled: true,
        replacementAppointmentId: replacement.id,
        bookingReference,
        tokenNumber
      };
    });
  }
}
