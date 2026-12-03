import { NextFunction, Request, Response } from 'express';
import { ProviderCategory } from '@prisma/client';
import { getProviderAdapter } from '../providers/providerAdapterFactory.js';
import { NotFoundError } from '../utils/errors.js';
import { resolveLocationCoordinates } from '../utils/geo.js';

export const providerController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const category =
        typeof req.query.category === 'string' &&
        Object.values(ProviderCategory).includes(req.query.category as ProviderCategory)
          ? (req.query.category as ProviderCategory)
          : undefined;

      const locationText = typeof req.query.location === 'string' ? req.query.location : undefined;
      const resolved = locationText ? resolveLocationCoordinates(locationText) : null;
      const lat = req.query.lat ? Number(req.query.lat) : resolved?.latitude;
      const lng = req.query.lng ? Number(req.query.lng) : resolved?.longitude;
      const maxDistanceKm = req.query.maxDistanceKm ? Number(req.query.maxDistanceKm) : undefined;

      const providers = await getProviderAdapter().discoverProviders({
        query: q,
        category,
        latitude: Number.isFinite(lat) ? lat : undefined,
        longitude: Number.isFinite(lng) ? lng : undefined,
        maxDistanceKm: Number.isFinite(maxDistanceKm) ? maxDistanceKm : undefined,
        limit: 25
      });

      res.json({ success: true, data: providers });
    } catch (err) {
      next(err);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const provider = await getProviderAdapter().getProviderDetails(String(req.params.id));
      if (!provider) throw new NotFoundError('Provider not found');
      res.json({ success: true, data: provider });
    } catch (err) {
      next(err);
    }
  },

  async getSlots(req: Request, res: Response, next: NextFunction) {
    try {
      const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
      const result = await getProviderAdapter().getAvailableSlots(
        String(req.params.id),
        serviceId,
        new Date()
      );
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async getQueue(req: Request, res: Response, next: NextFunction) {
    try {
      const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
      const status = await getProviderAdapter().getQueueStatus(String(req.params.id), serviceId);
      res.json({ success: true, data: status });
    } catch (err) {
      next(err);
    }
  }
};
