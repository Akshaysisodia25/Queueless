import { NextFunction, Request, Response } from 'express';
import { ApprovalActionType, MessageRole, Prisma } from '@prisma/client';
import { z } from 'zod';
import { centralOrchestrator } from '../agents/orchestrator/orchestrator.js';
import { prisma } from '../config/prisma.js';
import { approvalService } from '../services/approvalService.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';
import { chatRequestSchema } from '../validators/schemas.js';

const createApprovalBodySchema = z.object({
  conversationId: z.string().uuid().optional(),
  providerId: z.string().uuid(),
  serviceId: z.string().uuid(),
  slotId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  actionType: z.nativeEnum(ApprovalActionType).default(ApprovalActionType.BOOK_APPOINTMENT),
  notes: z.string().max(300).optional()
});

export const agentController = {
  async chat(req: Request, res: Response, next: NextFunction) {
    try {
      const input = chatRequestSchema.parse(req.body);
      const result = await centralOrchestrator.run({
        userId: req.user!.id,
        userRole: req.user!.role,
        conversationId: input.conversationId,
        message: input.message,
        location: input.location
      });

      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async listConversations(req: Request, res: Response, next: NextFunction) {
    try {
      const conversations = await prisma.conversation.findMany({
        where: { userId: req.user!.id },
        orderBy: { updatedAt: 'desc' },
        take: 30,
        include: {
          messages: { orderBy: { createdAt: 'desc' }, take: 1 }
        }
      });
      res.json({ success: true, data: conversations });
    } catch (err) {
      next(err);
    }
  },

  async getConversation(req: Request, res: Response, next: NextFunction) {
    try {
      const conv = await prisma.conversation.findUnique({
        where: { id: String(req.params.id) },
        include: {
          messages: { orderBy: { createdAt: 'asc' } },
          agentRuns: {
            orderBy: { startedAt: 'desc' },
            include: { toolCalls: { orderBy: { stepIndex: 'asc' } } }
          },
          approvalRequests: {
            orderBy: { createdAt: 'desc' },
            include: {
              provider: { select: { name: true, address: true, isDemo: true } },
              slot: { include: { service: { select: { name: true } } } }
            }
          }
        }
      });

      if (!conv) throw new NotFoundError('Conversation not found');
      if (conv.userId !== req.user!.id) throw new ForbiddenError('Access denied');

      res.json({ success: true, data: conv });
    } catch (err) {
      next(err);
    }
  },

  async listRuns(req: Request, res: Response, next: NextFunction) {
    try {
      const runs = await prisma.agentRun.findMany({
        where: { userId: req.user!.id },
        orderBy: { startedAt: 'desc' },
        take: 25,
        include: {
          toolCalls: { orderBy: { stepIndex: 'asc' } },
          approvalRequests: {
            select: {
              id: true,
              actionType: true,
              status: true,
              summary: true,
              expiresAt: true,
              decidedAt: true
            }
          }
        }
      });
      res.json({ success: true, data: runs });
    } catch (err) {
      next(err);
    }
  },

  async getRun(req: Request, res: Response, next: NextFunction) {
    try {
      const run = await prisma.agentRun.findUnique({
        where: { id: String(req.params.id) },
        include: {
          toolCalls: { orderBy: { stepIndex: 'asc' } },
          approvalRequests: true
        }
      });
      if (!run) throw new NotFoundError('Agent run not found');
      if (run.userId !== req.user!.id) throw new ForbiddenError('Access denied');

      res.json({ success: true, data: run });
    } catch (err) {
      next(err);
    }
  },

  async createApproval(req: Request, res: Response, next: NextFunction) {
    try {
      const body = createApprovalBodySchema.parse(req.body);
      const slot = await prisma.appointmentSlot.findUnique({
        where: { id: body.slotId },
        include: { provider: true, service: true }
      });
      if (!slot || slot.providerId !== body.providerId) {
        throw new NotFoundError('Slot not found for provider');
      }

      const approval = await approvalService.createApprovalRequest({
        userId: req.user!.id,
        conversationId: body.conversationId,
        providerId: body.providerId,
        slotId: body.slotId,
        appointmentId: body.appointmentId,
        actionType: body.actionType,
        actionParameters: {
          providerId: body.providerId,
          serviceId: body.serviceId,
          slotId: body.slotId,
          notes: body.notes
        },
        summary: `${body.actionType === 'RESCHEDULE_APPOINTMENT' ? 'Reschedule to' : 'Book'} ${slot.service.name} at ${slot.provider.name}`
      });

      res.status(201).json({ success: true, data: approval });
    } catch (err) {
      next(err);
    }
  },

  async approve(req: Request, res: Response, next: NextFunction) {
    try {
      const approvalId = String(req.params.id);
      const approvalBefore = await prisma.approvalRequest.findUnique({
        where: { id: approvalId },
        include: { provider: true, slot: { include: { service: true } } }
      });
      const outcome = await approvalService.approveAndExecute(approvalId, req.user!.id);

      if (approvalBefore?.conversationId) {
        const resultData = outcome.result as Record<string, unknown>;
        await prisma.message.create({
          data: {
            conversationId: approvalBefore.conversationId,
            role: MessageRole.ASSISTANT,
            content: `Booking confirmed at ${approvalBefore.provider.name} (${approvalBefore.slot.service.name}). Reference: ${resultData.bookingReference ?? 'Confirmed'}${resultData.tokenNumber ? `, Queue Token: ${resultData.tokenNumber}` : ''}.`,
            metadata: {
              cards: { confirmedBooking: outcome.result }
            } as Prisma.InputJsonValue
          }
        });
      }

      res.json({ success: true, data: outcome });
    } catch (err) {
      next(err);
    }
  },

  async reject(req: Request, res: Response, next: NextFunction) {
    try {
      const rejected = await approvalService.rejectRequest(String(req.params.id), req.user!.id);
      if (rejected.conversationId) {
        await prisma.message.create({
          data: {
            conversationId: rejected.conversationId,
            role: MessageRole.ASSISTANT,
            content: 'Understood — I cancelled that pending confirmation request. No booking was made.'
          }
        });
      }
      res.json({ success: true, data: rejected });
    } catch (err) {
      next(err);
    }
  }
};
