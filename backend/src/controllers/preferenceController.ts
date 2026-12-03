import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { resolveLocationCoordinates } from '../utils/geo.js';
import { updatePreferencesSchema } from '../validators/schemas.js';

export const preferenceController = {
  async get(req: Request, res: Response, next: NextFunction) {
    try {
      let pref = await prisma.userPreference.findUnique({
        where: { userId: req.user!.id }
      });
      if (!pref) {
        pref = await prisma.userPreference.create({
          data: { userId: req.user!.id }
        });
      }
      res.json({ success: true, data: pref });
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const input = updatePreferencesSchema.parse(req.body);
      const existing = await prisma.userPreference.findUnique({
        where: { userId: req.user!.id }
      });

      const resolved =
        input.preferredLocation && (input.latitude === undefined || input.longitude === undefined)
          ? resolveLocationCoordinates(input.preferredLocation)
          : null;

      const mergedNotif = {
        ...((existing?.notificationPreferences as Record<string, unknown>) ?? {
          inApp: true,
          email: false,
          telegram: false,
          reminderMinutesBefore: 30,
          delayThresholdMinutes: 15,
          turnAlertAheadCount: 2
        }),
        ...(input.notificationPreferences ?? {})
      };

      const mergedResched = {
        ...((existing?.reschedulingConstraints as Record<string, unknown>) ?? {
          maxDistanceKm: 10,
          sameProviderOnly: false,
          minWaitImprovementMinutes: 15,
          preferredTimeWindow: 'same_day'
        }),
        ...(input.reschedulingConstraints ?? {})
      };

      const updated = await prisma.userPreference.upsert({
        where: { userId: req.user!.id },
        create: {
          userId: req.user!.id,
          preferredLocation: input.preferredLocation ?? 'Bengaluru',
          latitude: input.latitude ?? resolved?.latitude ?? 12.9716,
          longitude: input.longitude ?? resolved?.longitude ?? 77.5946,
          timezone: input.timezone ?? 'Asia/Kolkata',
          maximumDistance: input.maximumDistance ?? 15,
          maximumWaitingTime: input.maximumWaitingTime ?? 45,
          telegramChatId: input.telegramChatId ?? null,
          autoRescheduleEnabled: input.autoRescheduleEnabled ?? false,
          notificationPreferences: mergedNotif as Prisma.InputJsonValue,
          reschedulingConstraints: mergedResched as Prisma.InputJsonValue
        },
        update: {
          ...(input.preferredLocation !== undefined ? { preferredLocation: input.preferredLocation } : {}),
          ...(input.latitude !== undefined
            ? { latitude: input.latitude }
            : resolved
              ? { latitude: resolved.latitude }
              : {}),
          ...(input.longitude !== undefined
            ? { longitude: input.longitude }
            : resolved
              ? { longitude: resolved.longitude }
              : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.maximumDistance !== undefined ? { maximumDistance: input.maximumDistance } : {}),
          ...(input.maximumWaitingTime !== undefined ? { maximumWaitingTime: input.maximumWaitingTime } : {}),
          ...(input.telegramChatId !== undefined ? { telegramChatId: input.telegramChatId } : {}),
          ...(input.autoRescheduleEnabled !== undefined
            ? { autoRescheduleEnabled: input.autoRescheduleEnabled }
            : {}),
          ...(input.notificationPreferences
            ? { notificationPreferences: mergedNotif as Prisma.InputJsonValue }
            : {}),
          ...(input.reschedulingConstraints
            ? { reschedulingConstraints: mergedResched as Prisma.InputJsonValue }
            : {})
        }
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
};
