import type { Language } from '../i18n/translations';
import type { EvaluatedStation } from '../types/fuel';
import { estimateRoadKm, LOCAL_RADIUS_KM } from './fuelMath';

/** What a pin on the map says about a price, seen from the stations around it. */
export type PriceLevel = 'best' | 'low' | 'normal' | 'high' | 'old' | 'none';

const HOUR_MS = 3_600_000;
const OLD_HOURS = 24;
/** A price older than this says nothing any more. */
const GONE_HOURS = 14 * 24;
const FEWEST_TO_COMPARE = 6;
/** Less than a cent from the middle is neither cheap nor expensive. */
const CLEAR_DIFFERENCE = 0.01 - 1e-9;
/** Spatial bucket (~38 km lat, ~19 km lng in southern Finland) for fast O(1) neighbor scans. */
const GRID_CELL_DEG = 0.35;

const ageHours = (item: EvaluatedStation, now: number) =>
  (now - Date.parse(item.priceEntry?.checkedAt ?? item.priceEntry?.updatedAt ?? '')) / HOUR_MS;

const isLiveEvFeed = (item: EvaluatedStation) =>
  Boolean(item.station.isEvFeed && item.priceEntry?.source === 'station_feed');

export function priceLevels(items: EvaluatedStation[], now: number): Map<string, PriceLevel> {
  const fresh = items.filter(
    (e) =>
      e.hasPrice &&
      e.priceEntry?.status !== 'disputed' &&
      e.antiTroll.status !== 'suspected_troll' &&
      (isLiveEvFeed(e) || ageHours(e, now) <= OLD_HOURS)
  );

  const grid = new Map<string, EvaluatedStation[]>();
  for (const e of fresh) {
    const key = `${Math.floor(e.station.lat / GRID_CELL_DEG)}:${Math.floor(e.station.lng / GRID_CELL_DEG)}`;
    const list = grid.get(key);
    if (list) list.push(e);
    else grid.set(key, [e]);
  }

  const compared = (item: EvaluatedStation): PriceLevel => {
    const { lat, lng } = item.station;
    const baseLat = Math.floor(lat / GRID_CELL_DEG);
    const baseLng = Math.floor(lng / GRID_CELL_DEG);
    const prices: number[] = [];
    for (let dLat = -1; dLat <= 1; dLat++) {
      for (let dLng = -2; dLng <= 2; dLng++) {
        const bucket = grid.get(`${baseLat + dLat}:${baseLng + dLng}`);
        if (!bucket) continue;
        for (const e of bucket) {
          if (estimateRoadKm(lat, lng, e.station.lat, e.station.lng) <= LOCAL_RADIUS_KM) {
            prices.push(e.effectivePrice);
          }
        }
      }
    }
    if (prices.length < FEWEST_TO_COMPARE) return 'normal';
    prices.sort((a, b) => a - b);
    const quarter = Math.floor(prices.length / 4);
    const half = prices.length / 2;
    const middle = (prices[Math.ceil(half) - 1] + prices[Math.floor(half)]) / 2;
    const price = item.effectivePrice;
    if (price <= prices[quarter - 1] && middle - price >= CLEAR_DIFFERENCE) return 'low';
    if (price >= prices[prices.length - quarter] && price - middle >= CLEAR_DIFFERENCE) return 'high';
    return 'normal';
  };

  const comparable = new Set(fresh);
  return new Map(
    items.map((item) => {
      const feed = isLiveEvFeed(item);
      const age = ageHours(item, now);
      let level: PriceLevel = 'normal';
      if (!item.hasPrice || (!feed && !(age <= GONE_HOURS))) level = 'none';
      else if (item.priceEntry?.status === 'disputed') level = 'old';
      else if (item.isBestDeal) level = 'best';
      else if (!feed && age > OLD_HOURS) level = 'old';
      else if (comparable.has(item)) level = compared(item);
      return [item.station.id, level];
    })
  );
}

/** The best station depends on the list that is shown: on a route it is another one than nearby. */
export function levelOf(item: EvaluatedStation, levels: Map<string, PriceLevel>): PriceLevel {
  if (item.isBestDeal) return 'best';
  const level = levels.get(item.station.id) ?? 'none';
  return level === 'best' ? 'low' : level;
}

/** "5 min", "2 h" / "2 t", "3 d" / "3 pv"; empty for a broken date. */
export function shortAge(updatedAt: string, now: number, lang: Language): string {
  const minutes = Math.max(1, Math.floor((now - Date.parse(updatedAt)) / 60_000));
  if (Number.isNaN(minutes)) return '';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${lang === 'fi' ? 't' : 'h'}`;
  return `${Math.floor(hours / 24)} ${lang === 'fi' ? 'pv' : 'd'}`;
}
