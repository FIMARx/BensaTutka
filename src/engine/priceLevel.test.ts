import { describe, expect, it } from 'vitest';
import type { EvaluatedStation } from '../types/fuel';
import { levelOf, priceLevels, shortAge } from './priceLevel';

const NOW = Date.parse('2026-12-25T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

/** Only what the levels look at. All stations are close together unless `lat` says otherwise. */
function station(
  id: string,
  price: number | null,
  more: {
    hours?: number;
    checkedHours?: number;
    lat?: number;
    best?: boolean;
    troll?: boolean;
    disputed?: boolean;
    evFeed?: boolean;
  } = {}
) {
  return {
    station: { id, lat: more.lat ?? 60.17, lng: 24.94, isEvFeed: more.evFeed ?? false },
    hasPrice: price !== null,
    effectivePrice: price ?? 0,
    priceEntry:
      price === null
        ? null
        : {
            updatedAt: hoursAgo(more.hours ?? 1),
            ...(more.checkedHours !== undefined ? { checkedAt: hoursAgo(more.checkedHours) } : {}),
            ...(more.disputed ? { status: 'disputed' } : {}),
            ...(more.evFeed ? { source: 'station_feed' } : {}),
          },
    antiTroll: { status: more.troll ? 'suspected_troll' : 'verified' },
    isBestDeal: more.best ?? false,
  } as unknown as EvaluatedStation;
}
const row = (prices: number[]) => prices.map((p, i) => station(`s${i}`, p));
const levels = (items: EvaluatedStation[]) => [...priceLevels(items, NOW).values()];
const EIGHT = [1.8, 1.82, 1.84, 1.86, 1.88, 1.9, 1.92, 1.94];

describe('priceLevels', () => {
  it('marks the cheapest and the most expensive quarter', () =>
    expect(levels(row(EIGHT))).toEqual(['low', 'low', 'normal', 'normal', 'normal', 'normal', 'high', 'high']));

  it('marks nothing when all cost the same', () =>
    expect(levels(row(Array(8).fill(1.8)))).toEqual(Array(8).fill('normal')));

  it('marks nothing for less than a cent', () =>
    expect(levels(row([1.8, 1.8, 1.805, 1.805, 1.805, 1.805, 1.81, 1.81]))).toEqual(Array(8).fill('normal')));

  it('needs six fresh prices to compare', () =>
    expect(levels(row([1.7, 1.8, 1.9, 2, 2.1]))).toEqual(Array(5).fill('normal')));

  it('knows the best, old and missing prices', () =>
    expect(
      levels([
        station('best', 1.8, { best: true }),
        station('day', 1.7, { hours: 25 }),
        station('weeks', 1.7, { hours: 15 * 24 }),
        station('empty', null),
      ])
    ).toEqual(['best', 'old', 'none', 'none']));

  it('compares only with stations nearby, and never with suspicious, disputed or old prices', () => {
    const far = row(EIGHT.map((p) => p - 0.5)).map((s, i) => station(`far${i}`, s.effectivePrice, { lat: 65 }));
    const odd = [
      station('troll', 1.1, { troll: true }),
      station('old', 1.1, { hours: 30 }),
      station('disputed', 1.1, { disputed: true }),
      station('rechecked', 1.88, { hours: 40, checkedHours: 2 }),
    ];
    const found = priceLevels([...row(EIGHT), ...far, ...odd], NOW);
    expect(found.get('s0')).toBe('low');
    expect(found.get('s2')).toBe('normal');
    expect(found.get('far7')).toBe('high');
    expect(found.get('troll')).toBe('normal');
    expect(found.get('disputed')).toBe('old');
    expect(found.get('rechecked')).toBe('normal');
  });

  it('keeps official live EV feed tariffs fresh past 24h without marking them old', () => {
    const hubs = [0.22, 0.25, 0.28, 0.3, 0.32, 0.35, 0.38, 0.42].map((p, i) =>
      station(`ev-${i}`, p, { hours: 72, evFeed: true })
    );
    const found = priceLevels(hubs, NOW);
    expect(found.get('ev-0')).toBe('low');
    expect(found.get('ev-7')).toBe('high');
  });
});

describe('levelOf', () => {
  it('follows the best station of the list that is shown', () => {
    const all = priceLevels([station('a', 1.8, { best: true }), station('b', 1.9)], NOW);
    expect(levelOf(station('b', 1.9, { best: true }), all)).toBe('best');
    expect(levelOf(station('a', 1.8), all)).toBe('low');
    expect(levelOf(station('new', 1.8), all)).toBe('none');
  });
});

describe('shortAge', () => {
  it('fits on a pin in both languages', () => {
    expect(shortAge(hoursAgo(5 / 60), NOW, 'fi')).toBe('5 min');
    expect(shortAge(hoursAgo(2.4), NOW, 'fi')).toBe('2 t');
    expect(shortAge(hoursAgo(2.4), NOW, 'en')).toBe('2 h');
    expect(shortAge(hoursAgo(80), NOW, 'fi')).toBe('3 pv');
    expect(shortAge(hoursAgo(80), NOW, 'en')).toBe('3 d');
  });

  it('never shows a price from the future or a broken date', () => {
    expect(shortAge(hoursAgo(-1), NOW, 'en')).toBe('1 min');
    expect(shortAge('', NOW, 'en')).toBe('');
  });
});
