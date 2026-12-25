import type { CycleDayPoint } from '../types/fuel';
import { finnishDateKey, shiftDateKey } from './finnishTime';

export const HISTORY_DAYS = 14;
const HIKE_EUR = 0.05;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface ReportedPrice {
  station_id: string;
  price: number;
  created_at: string;
}

export interface PriceHistory {
  days: CycleDayPoint[];
  /** Whether the days are from the stations nearby. Otherwise they are from all of Finland. */
  isLocal: boolean;
}

const to3 = (n: number) => Number(n.toFixed(3));

/** Daily average, lowest and highest reported price for the last 14 Finnish calendar days. */
export function summarizeDailyPrices(
  reports: Array<{ price: number; created_at: string }>,
  today = finnishDateKey()
): CycleDayPoint[] {
  const firstDay = shiftDateKey(today, 1 - HISTORY_DAYS);
  const byDay = new Map<string, number[]>();
  for (const { price: raw, created_at } of reports) {
    const price = Number(raw);
    const day = finnishDateKey(new Date(created_at));
    if (!(price > 0.5 && price < 4) || day < firstDay) continue;
    byDay.set(day, [...(byDay.get(day) ?? []), price]);
  }

  const points: CycleDayPoint[] = [];
  for (const [dateIso, prices] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
    const date = new Date(dateIso);
    const avgPrice = to3(prices.reduce((sum, p) => sum + p, 0) / prices.length);
    const previous = points.at(-1);
    points.push({
      dayLabel: `${date.getUTCDate()}.${date.getUTCMonth() + 1}.`,
      weekday: WEEKDAYS[date.getUTCDay()],
      dayOfWeek: date.getUTCDay(),
      dateIso,
      avgPrice,
      minPrice: to3(Math.min(...prices)),
      maxPrice: to3(Math.max(...prices)),
      isHikeDay: previous !== undefined && to3(avgPrice - previous.avgPrice) >= HIKE_EUR,
    });
  }
  return points;
}

/** The history nearby or, while it has less than two days, the one of all Finland. */
export function historyFor(
  reports: ReportedPrice[],
  nearbyStationIds: ReadonlySet<string>,
  today = finnishDateKey()
): PriceHistory {
  const local = summarizeDailyPrices(
    reports.filter((r) => nearbyStationIds.has(r.station_id)),
    today
  );
  if (local.length >= 2) return { days: local, isLocal: true };
  return { days: summarizeDailyPrices(reports, today), isLocal: false };
}

/** Which days get a label under the chart: the first, the last and evenly spaced ones between. */
export function labelledDays(count: number, most = 4): number[] {
  const steps = Math.min(most, count) - 1;
  if (steps <= 0) return [0];
  return Array.from({ length: steps + 1 }, (_, i) => Math.round((i * (count - 1)) / steps));
}
