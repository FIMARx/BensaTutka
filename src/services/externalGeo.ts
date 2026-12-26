import type { ActiveRoute, CityHub, Station, StationBrand, StationPerk } from '../types/fuel';
import { estimateRoadKm, haversineKm } from '../engine/fuelMath';
import { FINLAND_HUBS } from '../data/finlandStations';
import type { Language } from '../i18n/translations';
import { fetchJson } from './fetchJson';

export interface ResolvedPlace {
  /** "Kallio, Helsinki", or only the town */
  label: string;
  city: string;
  /** The position is outside every known town; `label` is the nearest one. */
  isNearest?: boolean;
}

export function placeLabel(place: ResolvedPlace, lang: Language): string {
  if (!place.isNearest) return place.label;
  return lang === 'fi' ? `Lähin: ${place.label}` : `Near ${place.label}`;
}

/**
 * Reverse-geocodes GPS coordinates into a crisp Finnish neighborhood / city label
 * using OpenStreetMap Nominatim, falling back to nearest Finnish hub if offline.
 */
export async function reverseGeocodeFinland(lat: number, lng: number): Promise<ResolvedPlace> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&zoom=14&accept-language=fi,en`;
    const { address: addr } = await fetchJson<{
      address?: {
        suburb?: string;
        neighbourhood?: string;
        quarter?: string;
        city?: string;
        town?: string;
        municipality?: string;
        village?: string;
      };
    }>(url, 4500);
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
  return { label: nearest.name, city: nearest.name, isNearest: bestDist > 25 };
}

/**
 * Fallback approximate city location via IP geolocation when browser GPS is unavailable or denied.
 * Only applies if the resolved IP coordinates lie within Finland.
 */
export async function fetchApproximateFinlandLocation(): Promise<{
  lat: number;
  lng: number;
  place: ResolvedPlace;
} | null> {
  try {
    const data = await fetchJson<{
      success?: boolean;
      latitude?: number;
      longitude?: number;
      city?: string;
    }>('https://ipwho.is/', 4000);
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
        place: { label: data.city || 'Suomi', city: data.city || '' },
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

export function isMobileDevice(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  platform = typeof navigator !== 'undefined' ? navigator.platform : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0
): boolean {
  const ua = userAgent.toLowerCase();
  return (
    ua.includes('android') ||
    /iphone|ipad|ipod/.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  );
}

/**
 * On mobile, omitting target="_blank" lets Android intents and iOS Universal Links
 * hand straight off to the native Waze / Google Maps / Apple Maps app instead of opening a web tab.
 */
export function getNavLinkProps(mobile = isMobileDevice()): { target?: '_blank'; rel?: string } {
  return mobile ? {} : { target: '_blank', rel: 'noopener noreferrer' };
}

export function getWazeNavigationUrl(
  lat: number,
  lng: number,
  platform: DeviceNavPlatform = detectDeviceNavPlatform()
): string {
  const coords = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  const webUrl = `https://waze.com/ul?ll=${coords}&navigate=yes`;
  if (platform === 'android') {
    return `intent://?ll=${coords}&navigate=yes#Intent;scheme=waze;package=com.waze;S.browser_fallback_url=${encodeURIComponent(webUrl)};end`;
  }
  return webUrl;
}

export function getGoogleMapsNavigationUrl(
  lat: number,
  lng: number,
  name: string,
  platform: DeviceNavPlatform = detectDeviceNavPlatform()
): string {
  const coords = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  const query = `api=1&destination=${coords}&travelmode=driving&query=${encodeURIComponent(name)}`;
  const webUrl = `https://www.google.com/maps/dir/?${query}`;
  if (platform === 'android') {
    return `intent://www.google.com/maps/dir/?${query}#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${encodeURIComponent(webUrl)};end`;
  }
  return webUrl;
}

export function getAppleMapsNavigationUrl(lat: number, lng: number, name: string): string {
  return `https://maps.apple.com/?daddr=${lat.toFixed(6)},${lng.toFixed(6)}&q=${encodeURIComponent(name)}&dirflg=d`;
}

export function getNativeMapsNavigationUrl(lat: number, lng: number, name: string): string {
  return isAppleDevice()
    ? getAppleMapsNavigationUrl(lat, lng, name)
    : getGoogleMapsNavigationUrl(lat, lng, name);
}

/**
 * Finnish towns, streets and other places from OpenStreetMap. Rejects when the search does not
 * answer, so that this is not mistaken for a place that does not exist.
 */
export async function searchPlacesOnline(query: string, signal?: AbortSignal): Promise<CityHub[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=fi&addressdetails=1&limit=6&accept-language=fi,en&q=${encodeURIComponent(query)}`;
  const rows = await fetchJson<
    Array<{
      place_id: number;
      lat: string;
      lon: string;
      name?: string;
      display_name: string;
      address?: {
        road?: string;
        house_number?: string;
        city?: string;
        town?: string;
        municipality?: string;
        village?: string;
        state?: string;
      };
    }>
  >(url, 6000, { signal });

  return rows.flatMap((r) => {
    const lat = Number.parseFloat(r.lat);
    const lng = Number.parseFloat(r.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const a = r.address ?? {};
    const city = a.city || a.town || a.municipality || a.village || '';
    const street = [a.road, a.house_number].filter(Boolean).join(' ');
    const name = r.name?.trim() || street || city || r.display_name.split(',')[0]?.trim() || query;
    const region = [
      street !== name ? street : '',
      city.toLowerCase() !== name.toLowerCase() ? city : '',
      a.state !== city ? a.state : '',
    ].filter(Boolean);
    return [{ id: `nom-${r.place_id}`, name, region: region.slice(0, 2).join(', ') || 'Suomi', lat, lng }];
  });
}

/**
 * The road route from the public OSRM server. Without an answer a straight line with an estimated
 * distance and time, marked with `isLiveOsrm: false`.
 */
export async function fetchRoadRoute(
  from: CityHub,
  to: CityHub,
  maxDetourKm: number
): Promise<ActiveRoute> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const data = await fetchJson<{
      routes?: Array<{
        distance: number;
        duration: number;
        geometry: { coordinates: [number, number][] };
      }>;
    }>(url, 8000);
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
  return 'Other';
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
  const { elements = [] } = await fetchJson<{ elements?: OsmElement[] }>(
    'https://overpass-api.de/api/interpreter',
    12_000,
    {
      method: 'POST',
      body: `data=${encodeURIComponent(query)}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }
  );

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
