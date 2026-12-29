import type { EvaluatedStation } from '../types/fuel';
import type { Language } from '../i18n/translations';
import { haversineKm } from './fuelMath';

export interface DrivePick {
  item: EvaluatedStation;
  bearingDeg: number;
  /** True when the station lies inside the forward driving cone along the current heading. */
  isAhead: boolean;
  /** Distance from live GPS fix (or active origin when GPS fix is unavailable). */
  liveDistanceKm: number;
}

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** Compass bearing in degrees [0, 360) from point A to point B. */
export function bearingDeg(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  const lat1 = fromLat * RAD;
  const lat2 = toLat * RAD;
  const dLng = (toLng - fromLng) * RAD;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) * DEG + 360) % 360;
}

/** Shortest unsigned angular difference in degrees [0, 180]. */
export function angularDiffDeg(a: number, b: number): number {
  const diff = Math.abs(((a - b) % 360 + 540) % 360 - 180);
  return diff;
}

/** Human-friendly direction relative to current travel heading. */
export function relativeTurnDirection(
  headingDeg: number | null,
  targetBearingDeg: number,
  lang: Language
): string {
  const fi = lang === 'fi';
  if (headingDeg === null || !Number.isFinite(headingDeg)) {
    return fi ? 'Lähellä' : 'Nearby';
  }
  const signed = ((targetBearingDeg - headingDeg) % 360 + 540) % 360 - 180;
  const abs = Math.abs(signed);
  if (abs <= 22) return fi ? 'Suoraan edessä' : 'Straight ahead';
  if (abs <= 70) {
    return signed > 0
      ? fi
        ? 'Edessä oikealla'
        : 'Ahead right'
      : fi
      ? 'Edessä vasemmalla'
      : 'Ahead left';
  }
  return fi ? 'Lähellä' : 'Nearby';
}

/**
 * Picks up to `count` best-value trustworthy stations for Car / Drive Mode.
 * When moving with a known heading, prefers stations inside the forward ±65° cone
 * (0.2–35 km ahead) ranked by net cost, falling back to nearest best-value stations.
 */
export function pickAheadStations(
  stations: EvaluatedStation[],
  origin: { lat: number; lng: number },
  headingDeg: number | null,
  count = 3,
  maxRadiusKm = 35
): DrivePick[] {
  const eligible: DrivePick[] = [];
  const hasHeading = headingDeg !== null && Number.isFinite(headingDeg);

  for (const item of stations) {
    if (!item.hasPrice) continue;
    if (item.antiTroll.status === 'suspected_troll') continue;
    if (item.priceEntry?.status === 'disputed') continue;
    const liveDistanceKm = Number(
      haversineKm(origin.lat, origin.lng, item.station.lat, item.station.lng).toFixed(1)
    );
    if (liveDistanceKm > maxRadiusKm) continue;
    const b = bearingDeg(origin.lat, origin.lng, item.station.lat, item.station.lng);
    const isAhead =
      hasHeading && liveDistanceKm >= 0.2 && angularDiffDeg(headingDeg, b) <= 65;
    eligible.push({ item, bearingDeg: b, isAhead, liveDistanceKm });
  }

  eligible.sort((a, b) => {
    if (a.isAhead !== b.isAhead) return a.isAhead ? -1 : 1;
    if (a.item.trueTotalCostEur !== b.item.trueTotalCostEur) {
      return a.item.trueTotalCostEur - b.item.trueTotalCostEur;
    }
    return a.liveDistanceKm - b.liveDistanceKm;
  });

  return eligible.slice(0, count);
}
