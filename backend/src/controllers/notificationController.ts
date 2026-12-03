import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';

export const notificationController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const notifications = await prisma.notification.findMany({
        where: { userId: req.user!.id },
        orderBy: { createdAt: 'desc' },
        take: 40
      });
      res.json({ success: true, data: notifications });
    } catch (err) {
      next(err);
    }
  },

  async markRead(req: Request, res: Response, next: NextFunction) {
    try {
      const notif = await prisma.notification.findUnique({ where: { id: String(req.params.id) } });
      if (!notif) throw new NotFoundError('Notification not found');
      if (notif.userId !== req.user!.id) throw new ForbiddenError('Access denied');

      const updated = await prisma.notification.update({
        where: { id: notif.id },
        data: { readAt: notif.readAt ?? new Date() }
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
};
