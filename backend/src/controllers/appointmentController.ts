import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import { getProviderAdapter } from '../providers/providerAdapterFactory.js';
import { reschedulingService } from '../services/reschedulingService.js';
import { socketHub } from '../sockets/socketHub.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';
import { cancelAppointmentSchema, rescheduleRequestSchema } from '../validators/schemas.js';

export const appointmentController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const appointments = await prisma.appointment.findMany({
        where: {
          userId: req.user!.id,
          ...(status ? { status: status as any } : {})
        },
        include: {
          provider: {
            select: { id: true, name: true, category: true, address: true, isDemo: true }
          },
          service: { select: { id: true, name: true, averageDurationMinutes: true } },
          slot: { select: { id: true, startTime: true, endTime: true } },
          queueEntry: {
            include: {
              queue: {
                select: { id: true, activeCounters: true, status: true, delayMinutes: true, lastUpdatedAt: true }
              }
            }
          }
        },
        orderBy: { createdAt: 'desc' }
      });
      res.json({ success: true, data: appointments });
    } catch (err) {
      next(err);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const appt = await prisma.appointment.findUnique({
        where: { id: String(req.params.id) },
        include: {
          provider: true,
          service: true,
          slot: true,
          queueEntry: { include: { queue: true } },
          rescheduledFrom: true,
          rescheduledTo: true
        }
      });
      if (!appt) throw new NotFoundError('Appointment not found');
      if (appt.userId !== req.user!.id) throw new ForbiddenError('Access denied');

      res.json({ success: true, data: appt });
    } catch (err) {
      next(err);
    }
  },

  async cancel(req: Request, res: Response, next: NextFunction) {
    try {
      const appointmentId = String(req.params.id);
      const body = cancelAppointmentSchema.parse(req.body ?? {});
      const appt = await prisma.appointment.findUnique({ where: { id: appointmentId } });
      if (!appt) throw new NotFoundError('Appointment not found');
      if (appt.userId !== req.user!.id) throw new ForbiddenError('Access denied');

      const result = await getProviderAdapter().cancelBooking(
        appointmentId,
        req.user!.id,
        body.reason
      );

      socketHub.emitToUser(req.user!.id, 'appointment.updated', {
        appointmentId,
        status: 'CANCELLED'
      });

      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async alternatives(req: Request, res: Response, next: NextFunction) {
    try {
      const sameProviderOnly = req.query.sameProviderOnly === 'true';
      const maxDistanceKm = req.query.maxDistanceKm ? Number(req.query.maxDistanceKm) : undefined;
      const result = await reschedulingService.findAlternativeSlots({
        appointmentId: String(req.params.id),
        userId: req.user!.id,
        sameProviderOnly,
        maxDistanceKm: Number.isFinite(maxDistanceKm) ? maxDistanceKm : undefined
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async reschedule(req: Request, res: Response, next: NextFunction) {
    try {
      const body = rescheduleRequestSchema.parse(req.body);
      const result = await reschedulingService.executeDirectReschedule({
        appointmentId: String(req.params.id),
        userId: req.user!.id,
        newSlotId: body.newSlotId,
        reason: body.reason,
        approvalRequestId: body.approvalRequestId
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
};
