import { ProviderCategory } from '@prisma/client';
import { getProviderAdapter } from '../../providers/providerAdapterFactory.js';
import { DiscoveredProvider } from '../../providers/types.js';
import { resolveLocationCoordinates } from '../../utils/geo.js';

export interface DiscoveryAgentInput {
  query: string;
  category?: ProviderCategory;
  locationText?: string;
  latitude?: number;
  longitude?: number;
  maxDistanceKm?: number;
}

const CATEGORY_HINTS: Array<{ keywords: string[]; category: ProviderCategory }> = [
  {
    keywords: ['doctor', 'dermatolog', 'skin', 'clinic', 'hospital', 'dentist', 'cardio', 'pediatric', 'physician', 'health', 'medical'],
    category: ProviderCategory.HOSPITAL_CLINIC
  },
  {
    keywords: ['lab', 'diagnostic', 'blood', 'test', 'pathology', 'scan', 'xray', 'mri', 'ultrasound', 'thyroid', 'checkup'],
    category: ProviderCategory.DIAGNOSTIC_LAB
  },
  {
    keywords: ['bank', 'kyc', 'loan', 'locker', 'account', 'branch', 'remittance', 'draft'],
    category: ProviderCategory.BANK
  },
  {
    keywords: ['government', 'aadhaar', 'passport', 'licence', 'license', 'rto', 'seva', 'kendra', 'certificate'],
    category: ProviderCategory.GOVERNMENT_OFFICE
  },
  {
    keywords: ['salon', 'hair', 'haircut', 'beard', 'spa', 'grooming', 'facial'],
    category: ProviderCategory.SALON
  },
  {
    keywords: ['car', 'vehicle', 'bike', 'two-wheeler', 'scooter', 'garage', 'service centre', 'service center', 'alignment', 'brake', 'auto'],
    category: ProviderCategory.VEHICLE_SERVICE
  }
];

export function inferCategoryFromQuery(query: string): ProviderCategory | undefined {
  const lower = query.toLowerCase();
  for (const hint of CATEGORY_HINTS) {
    if (hint.keywords.some((kw) => lower.includes(kw))) {
      return hint.category;
    }
  }
  return undefined;
}

export class ServiceDiscoveryAgent {
  readonly name = 'ServiceDiscoveryAgent';

  async execute(input: DiscoveryAgentInput): Promise<{
    resolvedCategory: ProviderCategory | null;
    resolvedCoordinates: { latitude: number; longitude: number; source: string } | null;
    providers: DiscoveredProvider[];
    summary: string;
  }> {
    const resolvedCategory = input.category ?? inferCategoryFromQuery(input.query) ?? null;

    let lat = input.latitude;
    let lng = input.longitude;
    let coordSource = 'explicit';

    if ((lat === undefined || lng === undefined) && input.locationText) {
      const resolved = resolveLocationCoordinates(input.locationText);
      if (resolved) {
        lat = resolved.latitude;
        lng = resolved.longitude;
        coordSource = `geocoded:${resolved.resolvedArea}`;
      }
    }

    const adapter = getProviderAdapter();
    const providers = await adapter.discoverProviders({
      query: input.query,
      category: resolvedCategory ?? undefined,
      latitude: lat,
      longitude: lng,
      maxDistanceKm: input.maxDistanceKm,
      limit: 10
    });

    return {
      resolvedCategory,
      resolvedCoordinates:
        lat !== undefined && lng !== undefined
          ? { latitude: lat, longitude: lng, source: coordSource }
          : null,
      providers,
      summary: `Discovered ${providers.length} provider(s)${resolvedCategory ? ` in ${resolvedCategory}` : ''}.`
    };
  }
}

export const serviceDiscoveryAgent = new ServiceDiscoveryAgent();
