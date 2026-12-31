import type { ActiveRoute, CityHub, Station, StationBrand, StationPerk } from '../types/fuel';
import { estimateRoadKm } from '../engine/fuelMath';
import { fetchJson } from './fetchJson';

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
