import { IntegrationType, ProviderCategory } from '@prisma/client';
import { env } from '../config/env.js';
import { ServiceUnavailableError, BadRequestError } from '../utils/errors.js';
import { calculateDistanceKm } from '../utils/geo.js';
import { sanitizeExternalText } from '../utils/sanitizer.js';
import { DemoProviderAdapter } from './demoProviderAdapter.js';
import {
  AvailableSlotInfo,
  BookingInput,
  BookingResult,
  DiscoveredProvider,
  DiscoveryQuery,
  ProviderAdapter,
  QueueStatusInfo
} from './types.js';

interface GooglePlacesResult {
  place_id: string;
  name: string;
  formatted_address?: string;
  vicinity?: string;
  rating?: number;
  geometry?: {
    location?: { lat: number; lng: number };
  };
}

export class GooglePlacesLiveAdapter implements ProviderAdapter {
  private demoFallback = new DemoProviderAdapter();

  async discoverProviders(query: DiscoveryQuery): Promise<DiscoveredProvider[]> {
    // Also check PostgreSQL partner providers (non-demo or partner API)
    const dbPartners = await this.demoFallback.discoverProviders(query);
    const partnerOnly = dbPartners.filter((p) => !p.isDemo);

    if (!env.GOOGLE_MAPS_API_KEY) {
      if (partnerOnly.length > 0) return partnerOnly;
      throw new ServiceUnavailableError(
        'Live mode requires GOOGLE_MAPS_API_KEY for external provider discovery, or enable DEMO_MODE=true.',
        'GOOGLE_MAPS_KEY_MISSING'
      );
    }

    const searchText = [query.query ?? query.category ?? 'clinic', 'Bengaluru']
      .filter(Boolean)
      .join(' ');
    const url = new URL('https://maps.googleapis.com/maps/api/place/textsearch/json');
    url.searchParams.set('query', searchText);
    if (query.latitude !== undefined && query.longitude !== undefined) {
      url.searchParams.set('location', `${query.latitude},${query.longitude}`);
      url.searchParams.set('radius', String(Math.round((query.maxDistanceKm ?? 15) * 1000)));
    }
    url.searchParams.set('key', env.GOOGLE_MAPS_API_KEY);

    const response = await fetch(url.toString(), {
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) {
      throw new ServiceUnavailableError(
        `Google Places API failed with HTTP ${response.status}`,
        'EXTERNAL_PROVIDER_ERROR'
      );
    }

    const payload = (await response.json()) as {
      status: string;
      results?: GooglePlacesResult[];
      error_message?: string;
    };

    if (payload.status !== 'OK' && payload.status !== 'ZERO_RESULTS') {
      throw new ServiceUnavailableError(
        `Google Places API returned status ${payload.status}: ${payload.error_message ?? 'Unknown error'}`,
        'EXTERNAL_PROVIDER_ERROR'
      );
    }

    const places = (payload.results ?? []).slice(0, query.limit ?? 8).map((place) => {
      const lat = place.geometry?.location?.lat ?? 12.9716;
      const lng = place.geometry?.location?.lng ?? 77.5946;
      const distanceKm =
        query.latitude !== undefined && query.longitude !== undefined
          ? calculateDistanceKm(query.latitude, query.longitude, lat, lng)
          : null;

      return {
        id: `gplaces:${place.place_id}`,
        name: sanitizeExternalText(place.name, 150),
        category: query.category ?? ProviderCategory.HOSPITAL_CLINIC,
        description: 'Discovered via Google Maps Places API. Live booking requires direct partner integration.',
        address: sanitizeExternalText(place.formatted_address ?? place.vicinity ?? 'Address unavailable', 250),
        city: 'Bengaluru',
        latitude: lat,
        longitude: lng,
        distanceKm,
        rating: place.rating ?? null,
        operatingHours: {},
        integrationType: IntegrationType.GOOGLE_PLACES_ONLY,
        externalProviderId: place.place_id,
        isDemo: false,
        capabilities: {
          supportsAvailability: false,
          supportsBooking: false,
          supportsQueue: false,
          supportsReschedule: false
        },
        services: []
      };
    });

    return [...partnerOnly, ...places];
  }

  async getProviderDetails(providerId: string): Promise<DiscoveredProvider | null> {
    if (providerId.startsWith('gplaces:')) {
      return null;
    }
    return this.demoFallback.getProviderDetails(providerId);
  }

  async getAvailableSlots(
    providerId: string,
    serviceId?: string,
    dateFrom?: Date,
    dateTo?: Date
  ): Promise<{ supported: boolean; reason?: string; slots: AvailableSlotInfo[] }> {
    if (providerId.startsWith('gplaces:')) {
      return {
        supported: false,
        reason:
          'Google Places discovery-only provider does not expose an authorized appointment availability API. QueueLess AI does not fabricate slots.',
        slots: []
      };
    }
    return this.demoFallback.getAvailableSlots(providerId, serviceId, dateFrom, dateTo);
  }

  async getQueueStatus(providerId: string, serviceId?: string): Promise<QueueStatusInfo> {
    if (providerId.startsWith('gplaces:')) {
      return {
        queueId: null,
        providerId,
        serviceId: serviceId ?? '',
        available: false,
        status: 'UNAVAILABLE',
        activeCounters: 0,
        customersWaiting: 0,
        customersServing: 0,
        averageServiceMinutes: 0,
        delayMinutes: 0,
        estimatedWaitMinutes: null,
        estimatedAt: new Date().toISOString(),
        isEstimate: true,
        note: 'Live queue telemetry is not supported for Google Places discovery-only businesses.'
      };
    }
    return this.demoFallback.getQueueStatus(providerId, serviceId);
  }

  async bookSlot(input: BookingInput): Promise<BookingResult> {
    if (input.providerId.startsWith('gplaces:')) {
      throw new BadRequestError(
        'Direct booking is not supported for discovery-only Google Places providers.',
        'BOOKING_UNSUPPORTED'
      );
    }
    return this.demoFallback.bookSlot(input);
  }

  async cancelBooking(appointmentId: string, userId: string, reason?: string) {
    return this.demoFallback.cancelBooking(appointmentId, userId, reason);
  }

  async rescheduleBooking(input: {
    previousAppointmentId: string;
    userId: string;
    newSlotId: string;
    reason?: string;
    approvalRequestId?: string;
    automatic?: boolean;
  }) {
    return this.demoFallback.rescheduleBooking(input);
  }
}
