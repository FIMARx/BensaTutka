import { describe, expect, it } from 'vitest';
import {
  computeWeeklyRhythm,
  historyFor,
  labelledDays,
  summarizeDailyPrices,
} from './priceHistory';

const today = '2026-12-24';

describe('summarizeDailyPrices', () => {
  it('counts a report made after midnight in Finland to the new day', () => {
    const days = summarizeDailyPrices(
      [
        { price: 2.0, created_at: '2026-12-22T21:59:00Z' }, // 23:59 on the 22nd
        { price: 2.1, created_at: '2026-12-22T22:30:00Z' }, // 00:30 on the 23rd
      ],
      today
    );
    expect(days.map((d) => [d.dateIso, d.avgPrice, d.dayOfWeek])).toEqual([
      ['2026-12-22', 2.0, 2],
      ['2026-12-23', 2.1, 3],
    ]);
  });

  it('gives average, lowest and highest per day and marks a jump of 5 cents or more', () => {
    const days = summarizeDailyPrices(
      [
        { price: 1.9, created_at: '2026-12-22T10:00:00Z' },
        { price: 2.0, created_at: '2026-12-22T12:00:00Z' },
        { price: 2.0, created_at: '2026-12-23T12:00:00Z' },
        { price: 2.04, created_at: '2026-12-24T12:00:00Z' },
      ],
      today
    );
    expect(days[0]).toMatchObject({ avgPrice: 1.95, minPrice: 1.9, maxPrice: 2.0, isHikeDay: false });
    expect(days.map((d) => d.isHikeDay)).toEqual([false, true, false]);
    expect(days[0].dayLabel).toBe('22.12.');
  });

  it('covers 14 calendar days including today and skips impossible prices', () => {
    const days = summarizeDailyPrices(
      [
        { price: 2.0, created_at: '2026-12-10T12:00:00Z' },
        { price: 2.0, created_at: '2026-12-11T12:00:00Z' },
        { price: 9.9, created_at: '2026-12-12T12:00:00Z' },
        { price: 2.0, created_at: '2026-12-24T12:00:00Z' },
      ],
      today
    );
    expect(days.map((d) => d.dateIso)).toEqual(['2026-12-11', '2026-12-24']);
  });
});

describe('historyFor', () => {
  const report = (station_id: string, price: number, day: number) => ({
    station_id,
    price,
    created_at: `2026-12-${day}T12:00:00Z`,
  });

  it('uses the stations nearby', () => {
    const history = historyFor(
      [report('near', 2.0, 21), report('near', 2.02, 22), report('far', 1.6, 22)],
      new Set(['near']),
      today
    );
    expect(history.isLocal).toBe(true);
    expect(history.days.map((d) => d.minPrice)).toEqual([2.0, 2.02]);
  });

  it('falls back to all of Finland while there is less than two days from nearby', () => {
    const history = historyFor(
      [report('near', 2.0, 21), report('far', 1.9, 21), report('far', 1.8, 22)],
      new Set(['near']),
      today
    );
    expect(history.isLocal).toBe(false);
    expect(history.days).toHaveLength(2);
  });
});

describe('labelledDays', () => {
  it('spreads four labels over any number of days, never the same twice', () => {
    expect(labelledDays(14)).toEqual([0, 4, 9, 13]);
    expect(labelledDays(6)).toEqual([0, 2, 3, 5]);
    expect(labelledDays(3)).toEqual([0, 1, 2]);
    expect(labelledDays(2)).toEqual([0, 1]);
    expect(labelledDays(1)).toEqual([0]);
  });
});

describe('computeWeeklyRhythm', () => {
  const day = (dateIso: string, dayOfWeek: number, avgPrice: number) => ({
    dayLabel: dateIso.slice(5),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dayOfWeek],
    dayOfWeek,
    dateIso,
    avgPrice,
    minPrice: avgPrice,
    maxPrice: avgPrice,
    isHikeDay: false,
  });

  it('falls back to the typical Finnish rhythm when fewer than 3 weekdays have reports', () => {
    const res = computeWeeklyRhythm([day('2026-12-21', 1, 1.75), day('2026-12-22', 2, 1.76)]);
    expect(res.isLive).toBe(false);
    expect(res.bars).toHaveLength(7);
    expect(res.bars.map((b) => b.dow)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(res.cheapestDow).toBe(2);
    expect(res.peakDow).toBe(3);
  });

  it('calculates real weekday averages, cheapest day, peak day and empty bars from user reports', () => {
    const res = computeWeeklyRhythm([
      day('2026-12-14', 1, 1.72),
      day('2026-12-21', 1, 1.74), // Mon avg = 1.730
      day('2026-12-22', 2, 1.70), // Tue avg = 1.700 (cheapest)
      day('2026-12-24', 4, 1.88), // Thu avg = 1.880 (peak)
      day('2026-12-25', 5, 1.82), // Fri avg = 1.820 (high)
    ]);
    expect(res.isLive).toBe(true);
    expect(res.cheapestDow).toBe(2);
    expect(res.peakDow).toBe(4);
    const mon = res.bars.find((b) => b.dow === 1)!;
    const tue = res.bars.find((b) => b.dow === 2)!;
    const wed = res.bars.find((b) => b.dow === 3)!;
    const thu = res.bars.find((b) => b.dow === 4)!;
    expect(mon.avgPrice).toBe(1.73);
    expect(tue.tone).toBe('low');
    expect(thu.tone).toBe('peak');
    expect(wed.avgPrice).toBeNull();
    expect(wed.tone).toBe('empty');
  });

  it('shows steady mid bars when all reported weekdays have nearly identical prices', () => {
    const res = computeWeeklyRhythm([
      day('2026-12-21', 1, 1.8),
      day('2026-12-22', 2, 1.801),
      day('2026-12-23', 3, 1.802),
    ]);
    expect(res.isLive).toBe(true);
    expect(res.cheapestDow).toBeNull();
    expect(res.peakDow).toBeNull();
    expect(res.bars.filter((b) => b.avgPrice !== null).every((b) => b.tone === 'mid')).toBe(true);
  });
});
