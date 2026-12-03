import { NotificationChannel, ProviderCategory, UserRole } from '@prisma/client';
import { z } from 'zod';
import { availabilityAgent } from '../agents/availability/availabilityAgent.js';
import { bookingAgent } from '../agents/booking/bookingAgent.js';
import { serviceDiscoveryAgent } from '../agents/discovery/serviceDiscoveryAgent.js';
import { queueMonitoringAgent } from '../agents/monitoring/queueMonitoringAgent.js';
import { notificationReschedulingAgent } from '../agents/notification/notificationReschedulingAgent.js';
import { prisma } from '../config/prisma.js';
import { getProviderAdapter } from '../providers/providerAdapterFactory.js';
import { resolveLocationCoordinates } from '../utils/geo.js';
import { sanitizeExternalText, sanitizeForLog } from '../utils/sanitizer.js';
import { updatePreferencesSchema } from '../validators/schemas.js';

export interface ToolExecutionContext {
  userId: string;
  userRole: UserRole;
  conversationId: string;
  agentRunId: string;
}

export interface ToolDefinition<TInput = unknown> {
  name: string;
  agentName: string;
  description: string;
  inputSchema: z.ZodType<TInput>;
  jsonSchema: Record<string, unknown>;
  timeoutMs: number;
  isWriteAction: boolean;
  execute: (args: TInput, ctx: ToolExecutionContext) => Promise<unknown>;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, toolName: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Tool '${toolName}' timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

const toolsList: ToolDefinition<any>[] = [
  {
    name: 'search_service_providers',
    agentName: 'ServiceDiscoveryAgent',
    description:
      'Discover nearby service providers matching a service query or category and user location.',
    inputSchema: z.object({
      query: z.string().min(1).max(200),
      category: z.nativeEnum(ProviderCategory).optional(),
      locationText: z.string().max(120).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      maxDistanceKm: z.number().min(1).max(100).optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Service or specialist requested, e.g. dermatologist, blood test, KYC' },
        category: {
          type: 'string',
          enum: Object.values(ProviderCategory),
          description: 'Optional provider category'
        },
        locationText: { type: 'string', description: 'City or neighborhood name, e.g. Indiranagar, Bengaluru' },
        latitude: { type: 'number' },
        longitude: { type: 'number' },
        maxDistanceKm: { type: 'number' }
      },
      required: ['query']
    },
    timeoutMs: 10000,
    isWriteAction: false,
    execute: async (args, ctx) => {
      let lat = args.latitude;
      let lng = args.longitude;
      let locText = args.locationText;
      if (lat === undefined || lng === undefined) {
        if (!locText) {
          const pref = await prisma.userPreference.findUnique({ where: { userId: ctx.userId } });
          if (pref) {
            locText = pref.preferredLocation;
            lat = pref.latitude ?? undefined;
            lng = pref.longitude ?? undefined;
          }
        }
      }
      return serviceDiscoveryAgent.execute({
        query: args.query,
        category: args.category,
        locationText: locText,
        latitude: lat,
        longitude: lng,
        maxDistanceKm: args.maxDistanceKm
      });
    }
  },
  {
    name: 'get_provider_details',
    agentName: 'ServiceDiscoveryAgent',
    description: 'Retrieve full details, address, services, rating, and booking capabilities of a provider.',
    inputSchema: z.object({
      providerId: z.string().min(1)
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        providerId: { type: 'string' }
      },
      required: ['providerId']
    },
    timeoutMs: 8000,
    isWriteAction: false,
    execute: async (args) => {
      const details = await getProviderAdapter().getProviderDetails(args.providerId);
      if (!details) return { found: false, error: 'Provider not found' };
      return { found: true, provider: details };
    }
  },
  {
    name: 'get_available_slots',
    agentName: 'AvailabilityAgent',
    description: 'Retrieve available appointment slots and current queue status for a provider.',
    inputSchema: z.object({
      providerId: z.string().min(1),
      serviceId: z.string().uuid().optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        providerId: { type: 'string' },
        serviceId: { type: 'string' }
      },
      required: ['providerId']
    },
    timeoutMs: 8000,
    isWriteAction: false,
    execute: async (args) => {
      return availabilityAgent.getProviderAvailability({
        providerId: args.providerId,
        serviceId: args.serviceId,
        dateFrom: new Date()
      });
    }
  },
  {
    name: 'get_queue_status',
    agentName: 'QueueMonitoringAgent',
    description: 'Retrieve current queue status, active counters, waiting count, and wait-time estimate for a provider.',
    inputSchema: z.object({
      providerId: z.string().min(1),
      serviceId: z.string().uuid().optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        providerId: { type: 'string' },
        serviceId: { type: 'string' }
      },
      required: ['providerId']
    },
    timeoutMs: 8000,
    isWriteAction: false,
    execute: async (args) => {
      return queueMonitoringAgent.getProviderQueueStatus(args.providerId, args.serviceId);
    }
  },
  {
    name: 'estimate_waiting_time',
    agentName: 'QueueMonitoringAgent',
    description: 'Compute an explainable queue wait-time estimate from queue parameters.',
    inputSchema: z.object({
      customersAhead: z.number().int().min(0),
      activeCounters: z.number().int().min(0),
      averageServiceMinutes: z.number().positive(),
      delayMinutes: z.number().int().min(0).optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        customersAhead: { type: 'integer' },
        activeCounters: { type: 'integer' },
        averageServiceMinutes: { type: 'number' },
        delayMinutes: { type: 'integer' }
      },
      required: ['customersAhead', 'activeCounters', 'averageServiceMinutes']
    },
    timeoutMs: 5000,
    isWriteAction: false,
    execute: async (args) => queueMonitoringAgent.estimateWait(args)
  },
  {
    name: 'compare_appointment_options',
    agentName: 'AvailabilityAgent',
    description:
      'Compare discovered providers by real slot availability, estimated waiting time (50%), distance (25%), timing suitability (15%), and rating (10%).',
    inputSchema: z.object({
      query: z.string().min(1),
      category: z.nativeEnum(ProviderCategory).optional(),
      locationText: z.string().optional(),
      latitude: z.number().optional(),
      longitude: z.number().optional(),
      maxWaitMinutes: z.number().int().positive().optional(),
      maxDistanceKm: z.number().positive().optional(),
      prioritizeShortestWait: z.boolean().optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Requested service name or keyword' },
        category: { type: 'string', enum: Object.values(ProviderCategory) },
        locationText: { type: 'string' },
        latitude: { type: 'number' },
        longitude: { type: 'number' },
        maxWaitMinutes: { type: 'integer' },
        maxDistanceKm: { type: 'number' },
        prioritizeShortestWait: { type: 'boolean' }
      },
      required: ['query']
    },
    timeoutMs: 12000,
    isWriteAction: false,
    execute: async (args, ctx) => {
      const pref = await prisma.userPreference.findUnique({ where: { userId: ctx.userId } });
      const resolved = args.locationText ? resolveLocationCoordinates(args.locationText) : null;
      const lat = args.latitude ?? resolved?.latitude ?? pref?.latitude ?? undefined;
      const lng = args.longitude ?? resolved?.longitude ?? pref?.longitude ?? undefined;

      const discovery = await serviceDiscoveryAgent.execute({
        query: args.query,
        category: args.category,
        locationText: args.locationText ?? pref?.preferredLocation,
        latitude: lat,
        longitude: lng,
        maxDistanceKm: args.maxDistanceKm ?? pref?.maximumDistance
      });

      const comparison = await availabilityAgent.compareAndRankOptions({
        providers: discovery.providers,
        serviceKeyword: args.query,
        maxWaitMinutes: args.maxWaitMinutes ?? pref?.maximumWaitingTime,
        maxDistanceKm: args.maxDistanceKm ?? pref?.maximumDistance,
        weights: args.prioritizeShortestWait
          ? { waitTime: 0.7, distance: 0.15, timingSuitability: 0.1, rating: 0.05 }
          : undefined
      });

      return {
        discoveredCount: discovery.providers.length,
        ...comparison
      };
    }
  },
  {
    name: 'request_booking_confirmation',
    agentName: 'BookingAgent',
    description:
      'Create a persistent human-in-the-loop approval request for booking a specific provider slot. Always call this before booking so the user can approve.',
    inputSchema: z.object({
      providerId: z.string().uuid(),
      serviceId: z.string().uuid(),
      slotId: z.string().uuid(),
      notes: z.string().max(300).optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        providerId: { type: 'string' },
        serviceId: { type: 'string' },
        slotId: { type: 'string' },
        notes: { type: 'string' }
      },
      required: ['providerId', 'serviceId', 'slotId']
    },
    timeoutMs: 8000,
    isWriteAction: true,
    execute: async (args, ctx) => {
      const approval = await bookingAgent.requestConfirmation({
        userId: ctx.userId,
        conversationId: ctx.conversationId,
        agentRunId: ctx.agentRunId,
        providerId: args.providerId,
        serviceId: args.serviceId,
        slotId: args.slotId,
        notes: args.notes ? sanitizeExternalText(args.notes, 300) : undefined
      });
      return {
        approvalRequestId: approval.id,
        status: approval.status,
        expiresAt: approval.expiresAt.toISOString(),
        summary: approval.summary,
        providerName: approval.provider.name,
        serviceName: approval.slot.service.name,
        slotStartTime: approval.slot.startTime.toISOString()
      };
    }
  },
  {
    name: 'book_appointment',
    agentName: 'BookingAgent',
    description:
      'Execute an appointment booking ONLY when a valid, non-expired approvalRequestId confirmed by the user exists.',
    inputSchema: z.object({
      providerId: z.string().uuid(),
      serviceId: z.string().uuid(),
      slotId: z.string().uuid(),
      approvalRequestId: z.string().uuid(),
      notes: z.string().max(300).optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        providerId: { type: 'string' },
        serviceId: { type: 'string' },
        slotId: { type: 'string' },
        approvalRequestId: { type: 'string' },
        notes: { type: 'string' }
      },
      required: ['providerId', 'serviceId', 'slotId', 'approvalRequestId']
    },
    timeoutMs: 10000,
    isWriteAction: true,
    execute: async (args, ctx) => {
      return bookingAgent.executeBooking({
        userId: ctx.userId,
        providerId: args.providerId,
        serviceId: args.serviceId,
        slotId: args.slotId,
        approvalRequestId: args.approvalRequestId,
        notes: args.notes
      });
    }
  },
  {
    name: 'get_user_appointments',
    agentName: 'QueueMonitoringAgent',
    description: 'List the authenticated user appointments along with their slot times and queue token status.',
    inputSchema: z.object({
      includeHistory: z.boolean().optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        includeHistory: { type: 'boolean' }
      }
    },
    timeoutMs: 8000,
    isWriteAction: false,
    execute: async (args, ctx) => {
      const appointments = await prisma.appointment.findMany({
        where: {
          userId: ctx.userId,
          ...(args.includeHistory
            ? {}
            : { status: { in: ['CONFIRMED', 'CHECKED_IN', 'IN_SERVICE'] } })
        },
        include: {
          provider: { select: { id: true, name: true, address: true, isDemo: true } },
          service: { select: { id: true, name: true } },
          slot: { select: { id: true, startTime: true, endTime: true } },
          queueEntry: {
            include: {
              queue: { select: { activeCounters: true, status: true, delayMinutes: true } }
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        take: 15
      });
      return { appointments };
    }
  },
  {
    name: 'cancel_appointment',
    agentName: 'BookingAgent',
    description: 'Cancel an existing active appointment owned by the authenticated user.',
    inputSchema: z.object({
      appointmentId: z.string().uuid(),
      reason: z.string().max(300).optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        appointmentId: { type: 'string' },
        reason: { type: 'string' }
      },
      required: ['appointmentId']
    },
    timeoutMs: 8000,
    isWriteAction: true,
    execute: async (args, ctx) => {
      return getProviderAdapter().cancelBooking(args.appointmentId, ctx.userId, args.reason);
    }
  },
  {
    name: 'monitor_appointment',
    agentName: 'QueueMonitoringAgent',
    description: 'Check live queue position, customers ahead, active counters, and wait estimate for a specific appointment.',
    inputSchema: z.object({
      appointmentId: z.string().uuid()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        appointmentId: { type: 'string' }
      },
      required: ['appointmentId']
    },
    timeoutMs: 8000,
    isWriteAction: false,
    execute: async (args, ctx) => {
      return queueMonitoringAgent.monitorAppointment(args.appointmentId, ctx.userId, ctx.userRole);
    }
  },
  {
    name: 'find_alternative_slots',
    agentName: 'NotificationReschedulingAgent',
    description: 'Find alternative slots at the same or nearby providers that offer shorter waiting times.',
    inputSchema: z.object({
      appointmentId: z.string().uuid(),
      maxDistanceKm: z.number().positive().optional(),
      sameProviderOnly: z.boolean().optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        appointmentId: { type: 'string' },
        maxDistanceKm: { type: 'number' },
        sameProviderOnly: { type: 'boolean' }
      },
      required: ['appointmentId']
    },
    timeoutMs: 10000,
    isWriteAction: false,
    execute: async (args, ctx) => {
      return notificationReschedulingAgent.findAlternatives({
        appointmentId: args.appointmentId,
        userId: ctx.userId,
        maxDistanceKm: args.maxDistanceKm,
        sameProviderOnly: args.sameProviderOnly
      });
    }
  },
  {
    name: 'request_reschedule_confirmation',
    agentName: 'NotificationReschedulingAgent',
    description: 'Create an approval request to reschedule an existing appointment to a better slot.',
    inputSchema: z.object({
      appointmentId: z.string().uuid(),
      newSlotId: z.string().uuid(),
      reason: z.string().max(300).optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        appointmentId: { type: 'string' },
        newSlotId: { type: 'string' },
        reason: { type: 'string' }
      },
      required: ['appointmentId', 'newSlotId']
    },
    timeoutMs: 8000,
    isWriteAction: true,
    execute: async (args, ctx) => {
      const approval = await notificationReschedulingAgent.requestRescheduleConfirmation({
        userId: ctx.userId,
        conversationId: ctx.conversationId,
        agentRunId: ctx.agentRunId,
        appointmentId: args.appointmentId,
        newSlotId: args.newSlotId,
        reason: args.reason
      });
      return {
        approvalRequestId: approval.id,
        status: approval.status,
        expiresAt: approval.expiresAt.toISOString(),
        summary: approval.summary
      };
    }
  },
  {
    name: 'reschedule_appointment',
    agentName: 'NotificationReschedulingAgent',
    description:
      'Execute rescheduling from an existing appointment to a new slot using a valid approvalRequestId. Secures the replacement before releasing the original.',
    inputSchema: z.object({
      appointmentId: z.string().uuid(),
      newSlotId: z.string().uuid(),
      approvalRequestId: z.string().uuid(),
      reason: z.string().max(300).optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        appointmentId: { type: 'string' },
        newSlotId: { type: 'string' },
        approvalRequestId: { type: 'string' },
        reason: { type: 'string' }
      },
      required: ['appointmentId', 'newSlotId', 'approvalRequestId']
    },
    timeoutMs: 10000,
    isWriteAction: true,
    execute: async (args, ctx) => {
      return notificationReschedulingAgent.executeReschedule({
        appointmentId: args.appointmentId,
        userId: ctx.userId,
        newSlotId: args.newSlotId,
        approvalRequestId: args.approvalRequestId,
        reason: args.reason
      });
    }
  },
  {
    name: 'send_notification',
    agentName: 'NotificationReschedulingAgent',
    description: 'Send a deduplicated notification to the authenticated user via their enabled channels.',
    inputSchema: z.object({
      title: z.string().min(1).max(120),
      content: z.string().min(1).max(500),
      appointmentId: z.string().uuid().optional(),
      channel: z.nativeEnum(NotificationChannel).optional(),
      deduplicationKey: z.string().max(120).optional()
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        content: { type: 'string' },
        appointmentId: { type: 'string' },
        channel: { type: 'string', enum: Object.values(NotificationChannel) },
        deduplicationKey: { type: 'string' }
      },
      required: ['title', 'content']
    },
    timeoutMs: 8000,
    isWriteAction: true,
    execute: async (args, ctx) => {
      return notificationReschedulingAgent.sendNotification({
        userId: ctx.userId,
        appointmentId: args.appointmentId,
        title: args.title,
        content: args.content,
        channel: args.channel,
        deduplicationKey: args.deduplicationKey
      });
    }
  },
  {
    name: 'get_user_preferences',
    agentName: 'Orchestrator',
    description: 'Retrieve the authenticated user saved location, maximum wait time, distance, and rescheduling constraints.',
    inputSchema: z.object({}),
    jsonSchema: {
      type: 'object',
      properties: {}
    },
    timeoutMs: 5000,
    isWriteAction: false,
    execute: async (_args, ctx) => {
      const pref = await prisma.userPreference.findUnique({ where: { userId: ctx.userId } });
      return { preference: pref };
    }
  },
  {
    name: 'update_user_preferences',
    agentName: 'Orchestrator',
    description: 'Update user location, maximum waiting time, maximum distance, or auto-rescheduling preferences.',
    inputSchema: updatePreferencesSchema,
    jsonSchema: {
      type: 'object',
      properties: {
        preferredLocation: { type: 'string' },
        latitude: { type: 'number' },
        longitude: { type: 'number' },
        maximumDistance: { type: 'number' },
        maximumWaitingTime: { type: 'integer' },
        autoRescheduleEnabled: { type: 'boolean' }
      }
    },
    timeoutMs: 6000,
    isWriteAction: true,
    execute: async (args, ctx) => {
      const resolved =
        args.preferredLocation && (args.latitude === undefined || args.longitude === undefined)
          ? resolveLocationCoordinates(args.preferredLocation)
          : null;

      const updated = await prisma.userPreference.upsert({
        where: { userId: ctx.userId },
        create: {
          userId: ctx.userId,
          preferredLocation: args.preferredLocation ?? 'Bengaluru',
          latitude: args.latitude ?? resolved?.latitude ?? 12.9716,
          longitude: args.longitude ?? resolved?.longitude ?? 77.5946,
          maximumDistance: args.maximumDistance ?? 15,
          maximumWaitingTime: args.maximumWaitingTime ?? 45,
          autoRescheduleEnabled: args.autoRescheduleEnabled ?? false
        },
        update: {
          ...(args.preferredLocation !== undefined ? { preferredLocation: args.preferredLocation } : {}),
          ...(args.latitude !== undefined
            ? { latitude: args.latitude }
            : resolved
              ? { latitude: resolved.latitude }
              : {}),
          ...(args.longitude !== undefined
            ? { longitude: args.longitude }
            : resolved
              ? { longitude: resolved.longitude }
              : {}),
          ...(args.maximumDistance !== undefined ? { maximumDistance: args.maximumDistance } : {}),
          ...(args.maximumWaitingTime !== undefined ? { maximumWaitingTime: args.maximumWaitingTime } : {}),
          ...(args.autoRescheduleEnabled !== undefined
            ? { autoRescheduleEnabled: args.autoRescheduleEnabled }
            : {})
        }
      });
      return { preference: updated };
    }
  }
];

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition<any>>();

  constructor(defs: ToolDefinition<any>[]) {
    for (const def of defs) {
      if (this.tools.has(def.name)) {
        throw new Error(`Duplicate tool registration: ${def.name}`);
      }
      this.tools.set(def.name, def);
    }
  }

  getTool(name: string): ToolDefinition<any> | undefined {
    return this.tools.get(name);
  }

  listToolNames(): string[] {
    return Array.from(this.tools.keys());
  }

  toOpenAITools() {
    return Array.from(this.tools.values()).map((t) => ({
      type: 'function' as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: t.jsonSchema
      }
    }));
  }

  async invoke(
    name: string,
    rawArgs: unknown,
    ctx: ToolExecutionContext
  ): Promise<{
    ok: boolean;
    agentName: string;
    data?: unknown;
    error?: string;
    status: 'SUCCESS' | 'FAILED' | 'TIMEOUT' | 'REJECTED';
    durationMs: number;
    sanitizedInput: unknown;
    sanitizedOutput: unknown;
  }> {
    const started = Date.now();
    const tool = this.tools.get(name);
    const sanitizedInput = sanitizeForLog(rawArgs);

    if (!tool) {
      return {
        ok: false,
        agentName: 'Orchestrator',
        error: `Unknown tool: ${name}`,
        status: 'REJECTED',
        durationMs: Date.now() - started,
        sanitizedInput,
        sanitizedOutput: { error: `Unknown tool: ${name}` }
      };
    }

    const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      const validationErr = `Invalid arguments for tool '${name}': ${JSON.stringify(parsed.error.flatten().fieldErrors)}`;
      return {
        ok: false,
        agentName: tool.agentName,
        error: validationErr,
        status: 'REJECTED',
        durationMs: Date.now() - started,
        sanitizedInput,
        sanitizedOutput: { error: validationErr }
      };
    }

    try {
      const result = await withTimeout(tool.execute(parsed.data, ctx), tool.timeoutMs, name);
      return {
        ok: true,
        agentName: tool.agentName,
        data: result,
        status: 'SUCCESS',
        durationMs: Date.now() - started,
        sanitizedInput,
        sanitizedOutput: sanitizeForLog(result)
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTimeout = msg.includes('timed out');
      return {
        ok: false,
        agentName: tool.agentName,
        error: msg,
        status: isTimeout ? 'TIMEOUT' : 'FAILED',
        durationMs: Date.now() - started,
        sanitizedInput,
        sanitizedOutput: { error: msg }
      };
    }
  }
}

export const toolRegistry = new ToolRegistry(toolsList);
