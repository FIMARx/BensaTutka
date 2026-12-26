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

export interface WeekdayRhythmBar {
  dow: number;
  en: string;
  fi: string;
  level: number;
  tone: 'low' | 'mid' | 'high' | 'peak' | 'empty';
  avgPrice: number | null;
}

export interface WeeklyRhythmSummary {
  isLive: boolean;
  bars: WeekdayRhythmBar[];
  cheapestDow: number | null;
  peakDow: number | null;
}

const WEEKDAY_ORDER: Array<{ dow: number; en: string; fi: string; defaultLevel: number; defaultTone: 'low' | 'mid' | 'high' | 'peak' }> = [
  { dow: 1, en: 'Mon', fi: 'Ma', defaultLevel: 28, defaultTone: 'low' },
  { dow: 2, en: 'Tue', fi: 'Ti', defaultLevel: 20, defaultTone: 'low' },
  { dow: 3, en: 'Wed', fi: 'Ke', defaultLevel: 96, defaultTone: 'peak' },
  { dow: 4, en: 'Thu', fi: 'To', defaultLevel: 74, defaultTone: 'high' },
  { dow: 5, en: 'Fri', fi: 'Pe', defaultLevel: 56, defaultTone: 'mid' },
  { dow: 6, en: 'Sat', fi: 'La', defaultLevel: 44, defaultTone: 'mid' },
  { dow: 0, en: 'Sun', fi: 'Su', defaultLevel: 36, defaultTone: 'low' },
];

const MIN_WEEKDAYS_FOR_LIVE_RHYTHM = 3;

/**
 * Calculates real weekday price averages from driver reports.
 * Falls back to the typical Finnish cycle (clearly marked `isLive: false`) until at least 3
 * distinct weekdays have reported prices.
 */
export function computeWeeklyRhythm(days: CycleDayPoint[]): WeeklyRhythmSummary {
  const buckets = new Map<number, number[]>();
  for (const pt of days) {
    if (!(pt.avgPrice > 0.5 && pt.avgPrice < 4)) continue;
    buckets.set(pt.dayOfWeek, [...(buckets.get(pt.dayOfWeek) ?? []), pt.avgPrice]);
  }

  if (buckets.size < MIN_WEEKDAYS_FOR_LIVE_RHYTHM) {
    return {
      isLive: false,
      bars: WEEKDAY_ORDER.map((d) => ({
        dow: d.dow,
        en: d.en,
        fi: d.fi,
        level: d.defaultLevel,
        tone: d.defaultTone,
        avgPrice: null,
      })),
      cheapestDow: 2,
      peakDow: 3,
    };
  }

  const avgs = new Map<number, number>();
  for (const [dow, list] of buckets) {
    avgs.set(dow, to3(list.reduce((sum, v) => sum + v, 0) / list.length));
  }

  const values = [...avgs.values()];
  const minAvg = Math.min(...values);
  const maxAvg = Math.max(...values);
  const spread = maxAvg - minAvg;
  const isFlat = spread < 0.005;

  let cheapestDow: number | null = null;
  let peakDow: number | null = null;
  if (!isFlat) {
    for (const d of WEEKDAY_ORDER) {
      const val = avgs.get(d.dow);
      if (val === undefined) continue;
      if (cheapestDow === null || val < avgs.get(cheapestDow)!) cheapestDow = d.dow;
      if (peakDow === null || val > avgs.get(peakDow)!) peakDow = d.dow;
    }
  }

  const bars: WeekdayRhythmBar[] = WEEKDAY_ORDER.map((d) => {
    const avg = avgs.get(d.dow) ?? null;
    if (avg === null) {
      return { dow: d.dow, en: d.en, fi: d.fi, level: 16, tone: 'empty', avgPrice: null };
    }
    if (isFlat) {
      return { dow: d.dow, en: d.en, fi: d.fi, level: 50, tone: 'mid', avgPrice: avg };
    }
    const ratio = (avg - minAvg) / spread;
    const tone: WeekdayRhythmBar['tone'] =
      ratio >= 0.85 ? 'peak' : ratio >= 0.6 ? 'high' : ratio <= 0.25 ? 'low' : 'mid';
    return {
      dow: d.dow,
      en: d.en,
      fi: d.fi,
      level: Math.round(20 + ratio * 76),
      tone,
      avgPrice: avg,
    };
  });

  return { isLive: true, bars, cheapestDow, peakDow };
}
