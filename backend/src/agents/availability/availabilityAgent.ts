import { getProviderAdapter } from '../../providers/providerAdapterFactory.js';
import { AvailableSlotInfo, DiscoveredProvider, QueueStatusInfo } from '../../providers/types.js';

export interface RankingWeights {
  waitTime: number;
  distance: number;
  timingSuitability: number;
  rating: number;
}

export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
  waitTime: 0.5,
  distance: 0.25,
  timingSuitability: 0.15,
  rating: 0.1
};

export interface RankedAppointmentOption {
  providerId: string;
  providerName: string;
  address: string;
  isDemo: boolean;
  serviceId: string;
  serviceName: string;
  slotId: string;
  startTime: string;
  endTime: string;
  remainingCapacity: number;
  distanceKm: number | null;
  rating: number | null;
  estimatedWaitMinutes: number | null;
  waitNote: string;
  score: number;
  explanation: string;
}

export class AvailabilityAgent {
  readonly name = 'AvailabilityAgent';

  async getProviderAvailability(params: {
    providerId: string;
    serviceId?: string;
    dateFrom?: Date;
    dateTo?: Date;
  }): Promise<{
    provider: DiscoveredProvider | null;
    supported: boolean;
    reason?: string;
    slots: AvailableSlotInfo[];
    queueStatus: QueueStatusInfo;
  }> {
    const adapter = getProviderAdapter();
    const [provider, slotResult, queueStatus] = await Promise.all([
      adapter.getProviderDetails(params.providerId),
      adapter.getAvailableSlots(params.providerId, params.serviceId, params.dateFrom, params.dateTo),
      adapter.getQueueStatus(params.providerId, params.serviceId)
    ]);

    return {
      provider,
      supported: slotResult.supported,
      reason: slotResult.reason,
      slots: slotResult.slots,
      queueStatus
    };
  }

  /**
   * Deterministically ranks candidate provider slots after applying hard constraints.
   * Weights default to: waitTime=50%, distance=25%, timingSuitability=15%, rating=10%.
   */
  async compareAndRankOptions(params: {
    providers: DiscoveredProvider[];
    serviceKeyword?: string;
    preferredTime?: Date;
    maxWaitMinutes?: number;
    maxDistanceKm?: number;
    weights?: Partial<RankingWeights>;
  }): Promise<{
    rankedOptions: RankedAppointmentOption[];
    filteredOutReasons: Array<{ providerName: string; reason: string }>;
    appliedWeights: RankingWeights;
  }> {
    const weights: RankingWeights = {
      waitTime: params.weights?.waitTime ?? DEFAULT_RANKING_WEIGHTS.waitTime,
      distance: params.weights?.distance ?? DEFAULT_RANKING_WEIGHTS.distance,
      timingSuitability: params.weights?.timingSuitability ?? DEFAULT_RANKING_WEIGHTS.timingSuitability,
      rating: params.weights?.rating ?? DEFAULT_RANKING_WEIGHTS.rating
    };
    const totalWeight = weights.waitTime + weights.distance + weights.timingSuitability + weights.rating;
    if (totalWeight > 0) {
      weights.waitTime /= totalWeight;
      weights.distance /= totalWeight;
      weights.timingSuitability /= totalWeight;
      weights.rating /= totalWeight;
    }

    const adapter = getProviderAdapter();
    const candidates: Array<{
      provider: DiscoveredProvider;
      slot: AvailableSlotInfo;
      queue: QueueStatusInfo;
      timingDiffMinutes: number;
    }> = [];
    const filteredOutReasons: Array<{ providerName: string; reason: string }> = [];

    const targetTime = params.preferredTime ?? new Date();

    const stopWords = new Set([
      'clinic', 'hospital', 'centre', 'center', 'service', 'appointment',
      'near', 'today', 'tomorrow', 'morning', 'bengaluru', 'bangalore',
      'branch', 'office', 'with', 'minimum', 'waiting', 'time', 'find', 'book',
      'need', 'visit', 'hours', 'dont', 'want', 'wait', 'for', 'the', 'and'
    ]);
    const kwTokens = (params.serviceKeyword ?? '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 2 && !stopWords.has(t));

    const anyProviderHasMatchingService =
      kwTokens.length > 0 &&
      params.providers.some((p) =>
        p.services.some((s) => {
          const sName = s.name.toLowerCase();
          return kwTokens.some((tok) => {
            const stem = tok.length > 6 ? tok.slice(0, 6) : tok;
            return sName.includes(tok) || sName.includes(stem);
          });
        })
      );

    for (const provider of params.providers) {
      if (!provider.capabilities.supportsAvailability || !provider.capabilities.supportsBooking) {
        filteredOutReasons.push({
          providerName: provider.name,
          reason: 'Provider does not support live availability/booking integration'
        });
        continue;
      }

      if (
        params.maxDistanceKm !== undefined &&
        provider.distanceKm !== null &&
        provider.distanceKm > params.maxDistanceKm
      ) {
        filteredOutReasons.push({
          providerName: provider.name,
          reason: `Distance ${provider.distanceKm} km exceeds maximum ${params.maxDistanceKm} km`
        });
        continue;
      }

      // Pick matching service if serviceKeyword provided
      let matchingService = provider.services[0];
      if (anyProviderHasMatchingService && provider.services.length > 0) {
        const found = provider.services.find((s) => {
          const sName = s.name.toLowerCase();
          return kwTokens.some((tok) => {
            const stem = tok.length > 6 ? tok.slice(0, 6) : tok;
            return sName.includes(tok) || sName.includes(stem);
          });
        });
        if (!found) {
          filteredOutReasons.push({
            providerName: provider.name,
            reason: `Does not offer requested service (${kwTokens.join(', ')})`
          });
          continue;
        }
        matchingService = found;
      }

      if (!matchingService) {
        filteredOutReasons.push({
          providerName: provider.name,
          reason: 'No matching active service found'
        });
        continue;
      }

      const [slotRes, queue] = await Promise.all([
        adapter.getAvailableSlots(provider.id, matchingService.id, new Date()),
        adapter.getQueueStatus(provider.id, matchingService.id)
      ]);

      if (!slotRes.supported || slotRes.slots.length === 0) {
        filteredOutReasons.push({
          providerName: provider.name,
          reason: slotRes.reason ?? 'No available appointment slots'
        });
        continue;
      }

      if (
        params.maxWaitMinutes !== undefined &&
        queue.estimatedWaitMinutes !== null &&
        queue.estimatedWaitMinutes > params.maxWaitMinutes
      ) {
        filteredOutReasons.push({
          providerName: provider.name,
          reason: `Estimated wait (~${queue.estimatedWaitMinutes}m) exceeds maximum (${params.maxWaitMinutes}m)`
        });
        continue;
      }

      // Take earliest 2 slots for comparison per provider
      for (const slot of slotRes.slots.slice(0, 2)) {
        const timingDiffMinutes = Math.abs(
          (new Date(slot.startTime).getTime() - targetTime.getTime()) / 60000
        );
        candidates.push({ provider, slot, queue, timingDiffMinutes });
      }
    }

    if (candidates.length === 0) {
      return { rankedOptions: [], filteredOutReasons, appliedWeights: weights };
    }

    const waits = candidates
      .map((c) => c.queue.estimatedWaitMinutes)
      .filter((w): w is number => w !== null);
    const maxWait = Math.max(1, ...waits);

    const dists = candidates
      .map((c) => c.provider.distanceKm)
      .filter((d): d is number => d !== null);
    const maxDist = Math.max(1, ...dists);

    const maxTimingDiff = Math.max(1, ...candidates.map((c) => c.timingDiffMinutes));

    const rankedOptions: RankedAppointmentOption[] = candidates.map((c) => {
      // Higher score is better [0..100]
      const waitScore =
        c.queue.estimatedWaitMinutes !== null
          ? 1 - c.queue.estimatedWaitMinutes / (maxWait + 1)
          : 0.2;
      const distScore =
        c.provider.distanceKm !== null ? 1 - c.provider.distanceKm / (maxDist + 1) : 0.5;
      const timingScore = 1 - c.timingDiffMinutes / (maxTimingDiff + 1);
      const ratingScore = c.provider.rating !== null ? Math.min(1, c.provider.rating / 5) : 0.5;

      const weighted =
        waitScore * weights.waitTime +
        distScore * weights.distance +
        timingScore * weights.timingSuitability +
        ratingScore * weights.rating;

      const score = Math.round(weighted * 1000) / 10;

      const explanationParts = [
        c.queue.estimatedWaitMinutes !== null
          ? `~${c.queue.estimatedWaitMinutes}m estimated wait`
          : 'wait time unavailable',
        c.provider.distanceKm !== null ? `${c.provider.distanceKm} km away` : 'distance N/A',
        c.provider.rating !== null ? `rated ${c.provider.rating}/5` : 'unrated'
      ];

      return {
        providerId: c.provider.id,
        providerName: c.provider.name,
        address: c.provider.address,
        isDemo: c.provider.isDemo,
        serviceId: c.slot.serviceId,
        serviceName: c.slot.serviceName,
        slotId: c.slot.slotId,
        startTime: c.slot.startTime,
        endTime: c.slot.endTime,
        remainingCapacity: c.slot.remainingCapacity,
        distanceKm: c.provider.distanceKm,
        rating: c.provider.rating,
        estimatedWaitMinutes: c.queue.estimatedWaitMinutes,
        waitNote: c.queue.note,
        score,
        explanation: `Ranked with score ${score}/100 (${explanationParts.join(', ')})`
      };
    });

    rankedOptions.sort((a, b) => b.score - a.score);

    // Deduplicate by provider so top recommendations show distinct providers first
    const seenProviders = new Set<string>();
    const distinctTop: RankedAppointmentOption[] = [];
    for (const opt of rankedOptions) {
      if (!seenProviders.has(opt.providerId)) {
        seenProviders.add(opt.providerId);
        distinctTop.push(opt);
      }
    }

    return {
      rankedOptions: distinctTop.slice(0, 5),
      filteredOutReasons,
      appliedWeights: weights
    };
  }
}

export const availabilityAgent = new AvailabilityAgent();
