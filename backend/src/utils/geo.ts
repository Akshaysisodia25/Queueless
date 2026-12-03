const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

export const BENGALURU_DEFAULT_COORDS = {
  latitude: 12.9716,
  longitude: 77.5946
};

const KNOWN_AREA_COORDS: Record<string, { latitude: number; longitude: number }> = {
  indiranagar: { latitude: 12.9784, longitude: 77.6408 },
  koramangala: { latitude: 12.9352, longitude: 77.6245 },
  jayanagar: { latitude: 12.9299, longitude: 77.5838 },
  whitefield: { latitude: 12.9698, longitude: 77.7500 },
  mgroad: { latitude: 12.9756, longitude: 77.6066 },
  malleshwaram: { latitude: 13.0055, longitude: 77.5692 },
  hsrlayout: { latitude: 12.9121, longitude: 77.6446 },
  hsr: { latitude: 12.9121, longitude: 77.6446 },
  electroniccity: { latitude: 12.8452, longitude: 77.6602 },
  marathahalli: { latitude: 12.9591, longitude: 77.6974 },
  rajajinagar: { latitude: 12.9982, longitude: 77.5530 },
  yelahanka: { latitude: 13.1007, longitude: 77.5963 },
  bengaluru: { latitude: 12.9716, longitude: 77.5946 },
  bangalore: { latitude: 12.9716, longitude: 77.5946 }
};

export function resolveLocationCoordinates(
  locationText?: string | null
): { latitude: number; longitude: number; resolvedArea: string } | null {
  if (!locationText) return null;
  const normalized = locationText.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [key, coords] of Object.entries(KNOWN_AREA_COORDS)) {
    if (normalized.includes(key)) {
      return { ...coords, resolvedArea: key };
    }
  }
  return null;
}
