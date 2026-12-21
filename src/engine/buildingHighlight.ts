import type { Feature, FeatureCollection, Geometry, Polygon, Position } from 'geojson';
import type { Station } from '../types/fuel';

const METERS_PER_DEG_LAT = 111_320;

function metersPerDegLng(lat: number): number {
  return METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
}

/**
 * Ray-casting point-in-polygon check on a GeoJSON linear ring.
 */
export function pointInRing(lng: number, lat: number, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersects =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Minimum distance in meters from (lng, lat) to any segment of a linear ring.
 * Returns 0 when the point lies inside the ring.
 */
export function distPointToRingMeters(lng: number, lat: number, ring: Position[]): number {
  if (ring.length < 3) return Number.POSITIVE_INFINITY;
  if (pointInRing(lng, lat, ring)) return 0;

  const scaleX = metersPerDegLng(lat);
  const scaleY = METERS_PER_DEG_LAT;
  let minSq = Number.POSITIVE_INFINITY;

  for (let i = 0; i < ring.length - 1; i++) {
    const ax = (ring[i][0] - lng) * scaleX;
    const ay = (ring[i][1] - lat) * scaleY;
    const bx = (ring[i + 1][0] - lng) * scaleX;
    const by = (ring[i + 1][1] - lat) * scaleY;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-6) {
      t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    }
    const px = ax + t * dx;
    const py = ay + t * dy;
    const dSq = px * px + py * py;
    if (dSq < minSq) minSq = dSq;
  }

  return Math.sqrt(minSq);
}

/**
 * Approximate area in square meters of a GeoJSON outer ring using local equirectangular Shoelace.
 */
export function approxRingAreaSqM(ring: Position[], refLat: number): number {
  if (ring.length < 3) return 0;
  const scaleX = metersPerDegLng(refLat);
  const scaleY = METERS_PER_DEG_LAT;
  const originLng = ring[0][0];
  const originLat = ring[0][1];
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const x1 = (ring[i][0] - originLng) * scaleX;
    const y1 = (ring[i][1] - originLat) * scaleY;
    const x2 = (ring[i + 1][0] - originLng) * scaleX;
    const y2 = (ring[i + 1][1] - originLat) * scaleY;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

export function createCirclePolygon(
  lng: number,
  lat: number,
  radiusMeters = 14,
  steps = 36
): Feature<Polygon> {
  const dLat = radiusMeters / METERS_PER_DEG_LAT;
  const dLng = radiusMeters / metersPerDegLng(lat);
  const ring: Position[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    ring.push([lng + Math.cos(angle) * dLng, lat + Math.sin(angle) * dLat]);
  }
  return {
    type: 'Feature',
    properties: { isFallback: true, render_height: 5, render_min_height: 0 },
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  };
}

export function isColdUnmannedStation(station: Pick<Station, 'brand' | 'name'>): boolean {
  if (station.brand === 'Neste Express') return true;
  return /automaatti|kylmäasema|express|truck|d-asema|automat/i.test(station.name);
}

export interface BuildingCandidate {
  geometry: Geometry;
  properties?: Record<string, unknown> | null;
}

interface ScoredBuilding {
  geometry: Polygon;
  distMeters: number;
  areaSqM: number;
  heightMeters: number;
  minHeightMeters: number;
  sig: string;
}

function explodeToPolygons(geom: Geometry): Position[][][] {
  if (geom.type === 'Polygon') {
    return geom.coordinates[0] ? [geom.coordinates] : [];
  }
  if (geom.type === 'MultiPolygon') {
    return geom.coordinates.filter((poly) => Boolean(poly[0]));
  }
  return [];
}

function scorePolygonCoords(
  polyCoords: Position[][],
  properties: Record<string, unknown> | null | undefined,
  lng: number,
  lat: number
): ScoredBuilding | null {
  const outerRing = polyCoords[0];
  if (!outerRing || outerRing.length < 3) return null;

  // Quick bounding-box prefilter (~80m) so exploding merged MultiPolygons stays sub-millisecond
  const maxDegLat = 0.00075;
  const maxDegLng = 0.0015;
  let nearAny = false;
  for (const pt of outerRing) {
    if (Math.abs(pt[1] - lat) <= maxDegLat && Math.abs(pt[0] - lng) <= maxDegLng) {
      nearAny = true;
      break;
    }
  }
  if (!nearAny) return null;

  const minDist = distPointToRingMeters(lng, lat, outerRing);
  const areaSqM = approxRingAreaSqM(outerRing, lat);

  const props = properties ?? {};
  const rawHeight = Number(props.render_height ?? props.height ?? 6);
  const rawMinHeight = Number(props.render_min_height ?? props.min_height ?? 0);
  const heightMeters = Number.isFinite(rawHeight) && rawHeight > 0 ? rawHeight : 6;
  const minHeightMeters = Number.isFinite(rawMinHeight) && rawMinHeight >= 0 ? rawMinHeight : 0;

  const first = outerRing[0];
  const mid = outerRing[Math.floor(outerRing.length / 2)];
  const sig = `${first[0].toFixed(5)},${first[1].toFixed(5)}|${mid[0].toFixed(5)},${mid[1].toFixed(5)}|${outerRing.length}`;

  return {
    geometry: {
      type: 'Polygon',
      coordinates: polyCoords,
    },
    distMeters: minDist,
    areaSqM,
    heightMeters,
    minHeightMeters,
    sig,
  };
}

/**
 * Selects the exact fuel canopy (and low-rise companion station shop building when present)
 * for a selected station from OpenFreeMap `building` vector features.
 * Explodes merged Planetiler/OpenFreeMap MultiPolygons into individual buildings first.
 * Falls back to a clean 14m amber target pad when no OSM canopy is mapped.
 */
export function buildSelectedStationHighlightGeoJson(
  candidates: BuildingCandidate[],
  station: Pick<Station, 'lng' | 'lat' | 'brand' | 'name'>
): FeatureCollection {
  const cold = isColdUnmannedStation(station);
  const seen = new Set<string>();
  const scored: ScoredBuilding[] = [];

  for (const c of candidates) {
    const polys = explodeToPolygons(c.geometry);
    for (const polyCoords of polys) {
      const s = scorePolygonCoords(polyCoords, c.properties, station.lng, station.lat);
      if (!s || s.distMeters > 30) continue;
      if (seen.has(s.sig)) continue;
      seen.add(s.sig);
      scored.push(s);
    }
  }

  scored.sort((a, b) => a.distMeters - b.distMeters);

  const selected: ScoredBuilding[] = [];

  // 1. Primary building(s): canopy / building directly under or touching the station pin
  const primaryMaxDist = cold ? 12 : 16;
  const insideHits = scored.filter((s) => s.distMeters === 0 && s.areaSqM <= 6000);
  if (insideHits.length > 0) {
    selected.push(...insideHits);
  } else {
    const closest = scored.find((s) => s.distMeters <= primaryMaxDist && s.areaSqM <= 4500);
    if (closest) {
      selected.push(closest);
      // Include split tile halves or immediately adjacent canopy piece
      for (const s of scored) {
        if (s !== closest && s.distMeters <= closest.distMeters + 3.5 && s.areaSqM <= 3000) {
          selected.push(s);
        }
      }
    }
  }

  // 2. Companion station shop / car-wash building right beside the canopy (for full-service stations)
  if (!cold) {
    for (const s of scored) {
      if (selected.includes(s)) continue;
      const isStationScale = s.heightMeters <= 12 && s.areaSqM >= 30 && s.areaSqM <= 2200;
      if (isStationScale && s.distMeters <= 28) {
        selected.push(s);
      }
    }
  }

  if (selected.length === 0) {
    return {
      type: 'FeatureCollection',
      features: [createCirclePolygon(station.lng, station.lat, 14)],
    };
  }

  return {
    type: 'FeatureCollection',
    features: selected.map((s) => ({
      type: 'Feature',
      properties: {
        isFallback: false,
        render_height: s.heightMeters,
        render_min_height: s.minHeightMeters,
      },
      geometry: s.geometry,
    })),
  };
}
