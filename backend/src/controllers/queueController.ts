import { NextFunction, Request, Response } from 'express';
import { queueService } from '../services/queueService.js';

export const queueController = {
  async getByAppointment(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await queueService.getQueueByAppointment(
        String(req.params.appointmentId),
        req.user!.id,
        req.user!.role
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async getHistory(req: Request, res: Response, next: NextFunction) {
    try {
      const events = await queueService.getQueueHistory(
        String(req.params.appointmentId),
        req.user!.id,
        req.user!.role
      );
      res.json({ success: true, data: events });
    } catch (err) {
      next(err);
    }
  }
};
