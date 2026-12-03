import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import { notificationService } from '../services/notificationService.js';
import { queueService } from '../services/queueService.js';
import { reschedulingService } from '../services/reschedulingService.js';

export const internalController = {
  async monitorQueues(_req: Request, res: Response, next: NextFunction) {
    try {
      const result = await queueService.monitorActiveQueuesAndReminders();
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async processNotifications(_req: Request, res: Response, next: NextFunction) {
    try {
      const processed = await notificationService.processPendingNotifications(50);
      res.json({ success: true, data: { processedCount: processed.length, processed } });
    } catch (err) {
      next(err);
    }
  },

  async processRescheduling(_req: Request, res: Response, next: NextFunction) {
    try {
      const delayedQueues = await prisma.queue.findMany({
        where: { delayMinutes: { gte: 15 } }
      });

      const results = [];
      for (const q of delayedQueues) {
        const actions = await reschedulingService.handleSignificantQueueDelay(
          q.id,
          q.delayMinutes,
          'Scheduled delay threshold check'
        );
        results.push({ queueId: q.id, actions });
      }
      res.json({ success: true, data: { evaluatedQueues: delayedQueues.length, results } });
    } catch (err) {
      next(err);
    }
  }
};
