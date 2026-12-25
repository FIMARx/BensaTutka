import { describe, expect, it } from 'vitest';
import { historyFor, labelledDays, summarizeDailyPrices } from './priceHistory';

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
