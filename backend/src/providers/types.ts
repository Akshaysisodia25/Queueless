import { IntegrationType, ProviderCategory, QueueStatus, SlotStatus } from '@prisma/client';

export interface DiscoveryQuery {
  query?: string;
  category?: ProviderCategory;
  latitude?: number;
  longitude?: number;
  maxDistanceKm?: number;
  limit?: number;
}

export interface DiscoveredProvider {
  id: string;
  name: string;
  category: ProviderCategory;
  description: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  distanceKm: number | null;
  rating: number | null;
  operatingHours: Record<string, string>;
  integrationType: IntegrationType;
  externalProviderId: string | null;
  isDemo: boolean;
  capabilities: {
    supportsAvailability: boolean;
    supportsBooking: boolean;
    supportsQueue: boolean;
    supportsReschedule: boolean;
  };
  services: Array<{
    id: string;
    name: string;
    category: ProviderCategory;
    averageDurationMinutes: number;
  }>;
}

export interface AvailableSlotInfo {
  slotId: string;
  providerId: string;
  serviceId: string;
  serviceName: string;
  startTime: string;
  endTime: string;
  remainingCapacity: number;
  capacity: number;
  status: SlotStatus;
}

export interface QueueStatusInfo {
  queueId: string | null;
  providerId: string;
  serviceId: string;
  available: boolean;
  status: QueueStatus | 'UNAVAILABLE';
  activeCounters: number;
  customersWaiting: number;
  customersServing: number;
  averageServiceMinutes: number;
  delayMinutes: number;
  estimatedWaitMinutes: number | null;
  estimatedAt: string;
  isEstimate: true;
  note: string;
}

export interface BookingInput {
  userId: string;
  providerId: string;
  serviceId: string;
  slotId: string;
  idempotencyKey: string;
  notes?: string;
}

export interface BookingResult {
  appointmentId: string;
  bookingReference: string;
  externalBookingId: string | null;
  tokenNumber: string | null;
  queuePosition: number | null;
  estimatedWaitMinutes: number | null;
  status: string;
  alreadyExisted: boolean;
}

export interface ProviderAdapter {
  discoverProviders(query: DiscoveryQuery): Promise<DiscoveredProvider[]>;
  getProviderDetails(providerId: string): Promise<DiscoveredProvider | null>;
  getAvailableSlots(
    providerId: string,
    serviceId?: string,
    dateFrom?: Date,
    dateTo?: Date
  ): Promise<{ supported: boolean; reason?: string; slots: AvailableSlotInfo[] }>;
  getQueueStatus(providerId: string, serviceId?: string): Promise<QueueStatusInfo>;
  bookSlot(input: BookingInput): Promise<BookingResult>;
  cancelBooking(appointmentId: string, userId: string, reason?: string): Promise<{ cancelled: boolean }>;
  rescheduleBooking(input: {
    previousAppointmentId: string;
    userId: string;
    newSlotId: string;
    reason?: string;
    approvalRequestId?: string;
    automatic?: boolean;
  }): Promise<{
    rescheduled: boolean;
    replacementAppointmentId: string;
    bookingReference: string;
    tokenNumber: string | null;
  }>;
}
