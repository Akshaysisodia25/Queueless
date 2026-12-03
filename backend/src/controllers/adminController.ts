import { NextFunction, Request, Response } from 'express';
import { IntegrationType, QueueEntryStatus, SlotStatus, UserRole } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { queueService } from '../services/queueService.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import {
  createProviderSchema,
  createSlotSchema,
  simulateDelaySchema,
  updateQueueSchema
} from '../validators/schemas.js';

export const adminController = {
  async listManagedProviders(req: Request, res: Response, next: NextFunction) {
    try {
      const where =
        req.user!.role === UserRole.SYSTEM_ADMIN ? {} : { adminUserId: req.user!.id };

      const providers = await prisma.provider.findMany({
        where,
        include: {
          services: true,
          queues: {
            include: {
              service: { select: { name: true } },
              entries: {
                where: {
                  status: {
                    in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED, QueueEntryStatus.SERVING]
                  }
                },
                orderBy: { position: 'asc' },
                include: {
                  appointment: {
                    select: { bookingReference: true, status: true }
                  }
                }
              },
              events: {
                orderBy: { createdAt: 'desc' },
                take: 10
              }
            }
          },
          _count: {
            select: { appointments: true, slots: true }
          }
        },
        orderBy: { name: 'asc' }
      });

      res.json({ success: true, data: providers });
    } catch (err) {
      next(err);
    }
  },

  async createProvider(req: Request, res: Response, next: NextFunction) {
    try {
      const input = createProviderSchema.parse(req.body);
      const provider = await prisma.provider.create({
        data: {
          name: input.name,
          category: input.category,
          description: input.description,
          address: input.address,
          city: input.city,
          latitude: input.latitude,
          longitude: input.longitude,
          operatingHours: input.operatingHours,
          integrationType: IntegrationType.DEMO_INTERNAL,
          isDemo: true,
          isActive: true,
          adminUserId: req.user!.id,
          services: input.serviceName
            ? {
                create: {
                  name: input.serviceName,
                  category: input.category,
                  averageDurationMinutes: input.averageDurationMinutes
                }
              }
            : undefined
        },
        include: { services: true }
      });

      // Create initial queue for created service if present
      if (provider.services[0]) {
        await prisma.queue.create({
          data: {
            providerId: provider.id,
            serviceId: provider.services[0].id,
            activeCounters: 1,
            averageServiceMinutes: input.averageDurationMinutes
          }
        });
      }

      res.status(201).json({ success: true, data: provider });
    } catch (err) {
      next(err);
    }
  },

  async createSlot(req: Request, res: Response, next: NextFunction) {
    try {
      const input = createSlotSchema.parse(req.body);
      const provider = await prisma.provider.findUnique({ where: { id: input.providerId } });
      if (!provider) throw new NotFoundError('Provider not found');

      if (
        req.user!.role !== UserRole.SYSTEM_ADMIN &&
        provider.adminUserId !== req.user!.id
      ) {
        throw new ForbiddenError('You do not administer this provider');
      }

      const start = new Date(input.startTime);
      const end = new Date(input.endTime);
      if (end <= start) {
        throw new BadRequestError('Slot endTime must be after startTime');
      }

      const slot = await prisma.appointmentSlot.create({
        data: {
          providerId: input.providerId,
          serviceId: input.serviceId,
          startTime: start,
          endTime: end,
          capacity: input.capacity,
          bookedCount: 0,
          status: SlotStatus.AVAILABLE
        }
      });

      res.status(201).json({ success: true, data: slot });
    } catch (err) {
      next(err);
    }
  },

  async updateQueue(req: Request, res: Response, next: NextFunction) {
    try {
      const input = updateQueueSchema.parse(req.body);
      const updated = await queueService.updateQueueCounters(
        String(req.params.id),
        req.user!.id,
        req.user!.role,
        input
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  async serveNext(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await queueService.serveNext(String(req.params.id), req.user!.id, req.user!.role);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async completeService(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await queueService.completeCurrentService(
        String(req.params.id),
        req.user!.id,
        req.user!.role
      );
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async simulateDelay(req: Request, res: Response, next: NextFunction) {
    try {
      const input = simulateDelaySchema.parse(req.body);
      const result = await queueService.simulateDelay(
        String(req.params.id),
        req.user!.id,
        req.user!.role,
        input.delayMinutes,
        input.reason
      );
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
};
