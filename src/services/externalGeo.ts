import type { ActiveRoute, CityHub, Station, StationBrand, StationPerk } from '../types/fuel';
import { estimateRoadKm, haversineKm } from '../engine/fuelMath';
import { FINLAND_HUBS } from '../data/finlandStations';

export interface ResolvedPlace {
  label: string;
  city: string;
}

/**
 * Reverse-geocodes GPS coordinates into a crisp Finnish neighborhood / city label
 * using OpenStreetMap Nominatim, falling back to nearest Finnish hub if offline.
 */
export async function reverseGeocodeFinland(lat: number, lng: number): Promise<ResolvedPlace> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&zoom=14&accept-language=fi,en`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        address?: {
          suburb?: string;
          neighbourhood?: string;
          quarter?: string;
          city?: string;
          town?: string;
          municipality?: string;
          village?: string;
        };
      };
      const addr = data.address;
      if (addr) {
        const city = addr.city || addr.town || addr.municipality || addr.village || '';
        const area = addr.suburb || addr.quarter || addr.neighbourhood || '';
        if (area && city && area.toLowerCase() !== city.toLowerCase()) {
          return { label: `${area}, ${city}`, city };
        }
        if (city) {
          return { label: city, city };
        }
      }
    }
  } catch {
    // Graceful fallback below
  }

  let nearest = FINLAND_HUBS[0];
  let bestDist = Infinity;
  for (const hub of FINLAND_HUBS) {
    const d = haversineKm(lat, lng, hub.lat, hub.lng);
    if (d < bestDist) {
      bestDist = d;
      nearest = hub;
    }
  }
  return {
    label: bestDist <= 25 ? nearest.name : `Near ${nearest.name}`,
    city: nearest.name,
  };
}

/**
 * Fallback approximate city location via IP geolocation when browser GPS is unavailable or denied.
 * Only applies if the resolved IP coordinates lie within Finland.
 */
export async function fetchApproximateFinlandLocation(): Promise<{
  lat: number;
  lng: number;
  label: string;
} | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch('https://ipwho.is/', { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      success?: boolean;
      latitude?: number;
      longitude?: number;
      city?: string;
      country_code?: string;
    };
    if (
      data.success &&
      typeof data.latitude === 'number' &&
      typeof data.longitude === 'number' &&
      data.latitude >= 59.3 &&
      data.latitude <= 70.3 &&
      data.longitude >= 19.0 &&
      data.longitude <= 32.0
    ) {
      return {
        lat: data.latitude,
        lng: data.longitude,
        label: data.city || 'Finland',
      };
    }
  } catch {
    // Ignore fallback failure
  }
  return null;
}

export type DeviceNavPlatform = 'apple' | 'android' | 'other';

export function detectDeviceNavPlatform(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  platform = typeof navigator !== 'undefined' ? navigator.platform : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0
): DeviceNavPlatform {
  const ua = userAgent.toLowerCase();
  if (ua.includes('android')) return 'android';
  if (
    /iphone|ipad|ipod|macintosh|mac os x/.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  ) {
    return 'apple';
  }
  return 'other';
}

export function isAppleDevice(): boolean {
  return detectDeviceNavPlatform() === 'apple';
}

export function getWazeNavigationUrl(lat: number, lng: number): string {
  return `https://waze.com/ul?ll=${lat.toFixed(6)},${lng.toFixed(6)}&navigate=yes`;
}

export function getGoogleMapsNavigationUrl(lat: number, lng: number, name: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}&destination_place_id=&travelmode=driving&query=${encodeURIComponent(name)}`;
}

export function getAppleMapsNavigationUrl(lat: number, lng: number, name: string): string {
  return `https://maps.apple.com/?daddr=${lat.toFixed(6)},${lng.toFixed(6)}&q=${encodeURIComponent(name)}&dirflg=d`;
}

export function getNativeMapsNavigationUrl(lat: number, lng: number, name: string): string {
  return isAppleDevice()
    ? getAppleMapsNavigationUrl(lat, lng, name)
    : getGoogleMapsNavigationUrl(lat, lng, name);
}

const EXTRA_FINLAND_PLACES: CityHub[] = [
  { id: 'hel-airport', name: 'Helsinki Airport (HEL)', region: 'Vantaa', lat: 60.3172, lng: 24.9633 },
  { id: 'levi', name: 'Levi (Sirkka)', region: 'Lappi', lat: 67.804, lng: 24.8089 },
  { id: 'ruka', name: 'Ruka (Kuusamo)', region: 'Pohjois-Pohjanmaa', lat: 66.1656, lng: 29.1462 },
  { id: 'tahko', name: 'Tahko (Nilsiä)', region: 'Pohjois-Savo', lat: 63.2856, lng: 28.0341 },
  { id: 'kotka', name: 'Kotka', region: 'Kymenlaakso', lat: 60.4664, lng: 26.9458 },
  { id: 'kouvola', name: 'Kouvola', region: 'Kymenlaakso', lat: 60.8679, lng: 26.7042 },
  { id: 'mikkeli', name: 'Mikkeli', region: 'Etelä-Savo', lat: 61.6887, lng: 27.2721 },
  { id: 'savonlinna', name: 'Savonlinna', region: 'Etelä-Savo', lat: 61.8688, lng: 28.8799 },
  { id: 'rauma', name: 'Rauma', region: 'Satakunta', lat: 61.1272, lng: 21.5113 },
  { id: 'kajaani', name: 'Kajaani', region: 'Kainuu', lat: 64.2222, lng: 27.7278 },
  { id: 'kemi', name: 'Kemi', region: 'Lappi', lat: 65.7364, lng: 24.5637 },
  { id: 'tornio', name: 'Tornio', region: 'Lappi', lat: 65.8481, lng: 24.1466 },
  { id: 'hanko', name: 'Hanko', region: 'Uusimaa', lat: 59.8233, lng: 22.968 },
  { id: 'naantali', name: 'Naantali', region: 'Varsinais-Suomi', lat: 60.4674, lng: 22.0243 },
  { id: 'hyvinkaa', name: 'Hyvinkää', region: 'Uusimaa', lat: 60.6306, lng: 24.8586 },
  { id: 'kokkola', name: 'Kokkola', region: 'Keski-Pohjanmaa', lat: 63.8385, lng: 23.1307 },
  { id: 'lohja', name: 'Lohja', region: 'Uusimaa', lat: 60.2486, lng: 24.0653 },
  { id: 'salo', name: 'Salo', region: 'Varsinais-Suomi', lat: 60.3831, lng: 23.1331 },
  { id: 'imatra', name: 'Imatra', region: 'Etelä-Karjala', lat: 61.1719, lng: 28.7524 },
];

export const ALL_QUICK_FINLAND_PLACES: CityHub[] = [...FINLAND_HUBS, ...EXTRA_FINLAND_PLACES];

/**
 * Searches any Finnish town, street address, airport, or resort via local quick hubs +
 * live OpenStreetMap Nominatim restricted strictly to Finland (`countrycodes=fi`).
 */
export async function searchFinlandPlaces(
  query: string,
  signal?: AbortSignal
): Promise<CityHub[]> {
  const q = query.trim().toLowerCase();
  if (!q) return FINLAND_HUBS.slice(0, 8);

  const localMatches = ALL_QUICK_FINLAND_PLACES.filter(
    (p) => p.name.toLowerCase().includes(q) || p.region.toLowerCase().includes(q)
  ).slice(0, 6);

  if (q.length < 2) return localMatches;

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=fi&addressdetails=1&limit=6&accept-language=fi,en&q=${encodeURIComponent(
      query.trim()
    )}`;
    const res = await fetch(url, { signal });
    if (!res.ok) return localMatches;
    const rows = (await res.json()) as Array<{
      place_id: number;
      lat: string;
      lon: string;
      name?: string;
      display_name: string;
      address?: {
        road?: string;
        house_number?: string;
        suburb?: string;
        city?: string;
        town?: string;
        municipality?: string;
        village?: string;
        state?: string;
      };
    }>;

    const remote: CityHub[] = rows
      .map((r) => {
        const lat = Number.parseFloat(r.lat);
        const lng = Number.parseFloat(r.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const a = r.address ?? {};
        const city = a.city || a.town || a.municipality || a.village || '';
        const street = [a.road, a.house_number].filter(Boolean).join(' ');
        const primaryName =
          r.name?.trim() ||
          street ||
          city ||
          r.display_name.split(',')[0]?.trim() ||
          query.trim();
        const regionParts = [
          street && street !== primaryName ? street : '',
          city && city.toLowerCase() !== primaryName.toLowerCase() ? city : '',
          a.state && a.state !== city ? a.state : '',
        ].filter(Boolean);
        return {
          id: `nom-${r.place_id}`,
          name: primaryName,
          region: regionParts.slice(0, 2).join(', ') || 'Finland',
          lat,
          lng,
        };
      })
      .filter((x): x is CityHub => Boolean(x));

    // Merge local quick hubs first, then unique Nominatim places
    const merged: CityHub[] = [...localMatches];
    for (const item of remote) {
      const dup = merged.some(
        (m) =>
          m.name.toLowerCase() === item.name.toLowerCase() ||
          (Math.abs(m.lat - item.lat) < 0.015 && Math.abs(m.lng - item.lng) < 0.03)
      );
      if (!dup) merged.push(item);
    }
    return merged.slice(0, 8);
  } catch {
    return localMatches;
  }
}

/**
 * Fetches a real Finnish highway route using the public OSRM API.
 * Falls back cleanly to a smooth corridor polyline if the network is offline or rate-limited.
 */
export async function fetchRoadRoute(
  from: CityHub,
  to: CityHub,
  maxDetourKm: number
): Promise<ActiveRoute> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        routes?: Array<{
          distance: number;
          duration: number;
          geometry: { coordinates: [number, number][] };
        }>;
      };
      const route = data.routes?.[0];
      if (route?.geometry?.coordinates?.length) {
        return {
          from,
          to,
          coordinates: route.geometry.coordinates,
          distanceKm: Number((route.distance / 1000).toFixed(1)),
          durationMin: Math.round(route.duration / 60),
          maxDetourKm,
          isLiveOsrm: true,
        };
      }
    }
  } catch {
    // Graceful fallback below
  }

  // Smooth interpolated fallback corridor
  const steps = 20;
  const coordinates: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    coordinates.push([from.lng + (to.lng - from.lng) * t, from.lat + (to.lat - from.lat) * t]);
  }
  const distanceKm = Number(estimateRoadKm(from.lat, from.lng, to.lat, to.lng).toFixed(1));
  return {
    from,
    to,
    coordinates,
    distanceKm,
    durationMin: Math.round((distanceKm / 88) * 60),
    maxDetourKm,
    isLiveOsrm: false,
  };
}

function detectBrand(rawName: string, rawBrand: string): StationBrand | null {
  const combined = `${rawBrand} ${rawName}`.toLowerCase();
  if (combined.includes('teboil')) return null;
  if (combined.includes('neste') && combined.includes('express')) return 'Neste Express';
  if (combined.includes('neste')) return 'Neste';
  if (combined.includes('st1')) return 'St1';
  if (/\babc\b/.test(combined) || combined.includes('abc!') || combined.includes('abc-')) return 'ABC';
  if (/\bseo\b/.test(combined) || combined.includes('energiaosuuskunta')) return 'SEO';
  return null;
}

interface OsmElement {
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/**
 * Fetches REAL fuel stations anywhere in Finland from OpenStreetMap Overpass API.
 * Stations start with empty prices until verified drivers report live pump signs.
 */
export async function fetchOsmStationsNear(
  lat: number,
  lng: number,
  radiusMeters = 12_000
): Promise<Station[]> {
  const query = `[out:json][timeout:10];(node["amenity"="fuel"](around:${radiusMeters},${lat},${lng});way["amenity"="fuel"](around:${radiusMeters},${lat},${lng}););out center 25;`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: `data=${encodeURIComponent(query)}`,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: controller.signal,
  });
  clearTimeout(timer);

  if (!res.ok) {
    throw new Error(`OpenStreetMap Overpass returned HTTP ${res.status}`);
  }

  const json = (await res.json()) as { elements?: OsmElement[] };
  const elements = json.elements ?? [];

  return elements
    .map((el): Station | null => {
      const sLat = el.lat ?? el.center?.lat;
      const sLng = el.lon ?? el.center?.lon;
      if (typeof sLat !== 'number' || typeof sLng !== 'number') return null;

      const tags = el.tags ?? {};
      const brand = detectBrand(tags.name ?? '', tags.brand ?? tags.operator ?? '');
      if (!brand) return null;
      const name = tags.name || `${brand} Station`;
      const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
      const city = tags['addr:city'] || 'Finland';
      const address = [street, tags['addr:postcode'], city].filter(Boolean).join(', ') || `${sLat.toFixed(4)}, ${sLng.toFixed(4)}`;

      const perks: StationPerk[] = [];
      if (tags.opening_hours === '24/7' || tags.self_service === 'yes') perks.push('24_7');
      if (tags.car_wash === 'yes') perks.push('car_wash');
      if (tags['car_wash:brushless'] === 'yes' || tags.brushless === 'yes') perks.push('touchless_wash');
      if (tags.compressed_air === 'yes' && tags['compressed_air:fee'] !== 'yes') perks.push('free_air');
      if (tags.vacuum_cleaner && tags.vacuum_cleaner !== 'no') perks.push('vacuum');
      if ((tags.shop && tags.shop !== 'no') || tags.cafe === 'yes' || tags.fast_food === 'yes') {
        perks.push('shop_cafe');
      }
      if (tags['fuel:HGV_diesel'] === 'yes' || tags['fuel:adblue'] === 'yes' || tags.hgv === 'yes') {
        perks.push('high_flow_diesel');
      }
      if (perks.length === 0) perks.push('24_7');

      return {
        id: `osm-${el.id}`,
        name,
        brand,
        city,
        region: 'OpenStreetMap',
        address,
        lat: sLat,
        lng: sLng,
        perks,
        prices: {},
        supportsRe85: tags['fuel:e85'] === 'yes',
        isOsmLive: true,
      };
    })
    .filter((s): s is Station => s !== null);
}
