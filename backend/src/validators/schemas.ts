import { z } from 'zod';
import { ProviderCategory, QueueStatus } from '@prisma/client';

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  preferredLocation: z.string().trim().max(120).optional()
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1)
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(10).optional()
});

export const updatePreferencesSchema = z.object({
  preferredLocation: z.string().trim().min(2).max(120).optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  maximumDistance: z.number().min(1).max(100).optional(),
  maximumWaitingTime: z.number().int().min(5).max(360).optional(),
  telegramChatId: z.string().trim().max(64).nullable().optional(),
  autoRescheduleEnabled: z.boolean().optional(),
  notificationPreferences: z
    .object({
      inApp: z.boolean().optional(),
      email: z.boolean().optional(),
      telegram: z.boolean().optional(),
      reminderMinutesBefore: z.number().int().min(5).max(180).optional(),
      delayThresholdMinutes: z.number().int().min(5).max(120).optional(),
      turnAlertAheadCount: z.number().int().min(1).max(10).optional()
    })
    .optional(),
  reschedulingConstraints: z
    .object({
      maxDistanceKm: z.number().min(1).max(100).optional(),
      sameProviderOnly: z.boolean().optional(),
      minWaitImprovementMinutes: z.number().int().min(5).max(180).optional(),
      preferredTimeWindow: z.enum(['any', 'same_day', 'morning', 'afternoon', 'evening']).optional()
    })
    .optional()
});

export const chatRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000),
  location: z
    .object({
      label: z.string().trim().max(120).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional()
    })
    .optional()
});

export const rescheduleRequestSchema = z.object({
  newSlotId: z.string().uuid(),
  reason: z.string().trim().max(300).optional(),
  approvalRequestId: z.string().uuid().optional()
});

export const cancelAppointmentSchema = z.object({
  reason: z.string().trim().max(300).optional()
});

export const createProviderSchema = z.object({
  name: z.string().trim().min(2).max(150),
  category: z.nativeEnum(ProviderCategory),
  description: z.string().trim().min(5).max(500),
  address: z.string().trim().min(5).max(250),
  city: z.string().trim().min(2).max(80).default('Bengaluru'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  operatingHours: z.record(z.string()).default({
    monday: '09:00-18:00',
    tuesday: '09:00-18:00',
    wednesday: '09:00-18:00',
    thursday: '09:00-18:00',
    friday: '09:00-18:00'
  }),
  serviceName: z.string().trim().min(2).max(120).optional(),
  averageDurationMinutes: z.number().int().min(5).max(180).default(15)
});

export const createSlotSchema = z.object({
  providerId: z.string().uuid(),
  serviceId: z.string().uuid(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  capacity: z.number().int().min(1).max(50).default(2)
});

export const updateQueueSchema = z.object({
  activeCounters: z.number().int().min(0).max(50).optional(),
  status: z.nativeEnum(QueueStatus).optional(),
  averageServiceMinutes: z.number().min(1).max(180).optional(),
  delayMinutes: z.number().int().min(0).max(300).optional()
});

export const simulateDelaySchema = z.object({
  delayMinutes: z.number().int().min(5).max(180),
  reason: z.string().trim().min(3).max(240).default('Unexpected counter slowdown / emergency case')
});
