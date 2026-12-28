import { describe, expect, it } from 'vitest';
import type { PriceEntry } from '../types/fuel';
import { applyPriceChanges, countPrices, mergeLiveSnapshot, type LivePrices } from './livePrices';

const entry = (price: number, updatedAt = '2026-12-28T18:00:00Z') =>
  ({ price, updatedAt, checkedAt: updatedAt }) as PriceEntry;

describe('applyPriceChanges', () => {
  const loaded: LivePrices = { a: { '95E10': entry(1.9), diesel: entry(1.8) } };

  it('adds and replaces single prices and leaves the rest alone', () => {
    const next = applyPriceChanges(loaded, [
      { stationId: 'a', fuelType: '95E10', entry: entry(1.95) },
      { stationId: 'b', fuelType: 'diesel', entry: entry(1.7) },
    ]);
    expect(next.a['95E10']?.price).toBe(1.95);
    expect(next.a.diesel?.price).toBe(1.8);
    expect(next.b.diesel?.price).toBe(1.7);
    expect(loaded.a['95E10']?.price).toBe(1.9);
  });

  it('removes a price that the server deleted', () => {
    const next = applyPriceChanges(loaded, [{ stationId: 'a', fuelType: 'diesel', entry: null }]);
    expect(next.a).toEqual({ '95E10': entry(1.9) });
  });

  it('ends with the last of several changes to one price', () => {
    const next = applyPriceChanges(loaded, [
      { stationId: 'a', fuelType: '95E10', entry: null },
      { stationId: 'a', fuelType: '95E10', entry: entry(2) },
    ]);
    expect(next.a['95E10']?.price).toBe(2);
  });

  it('counts prices, not stations', () => {
    expect(countPrices(loaded)).toBe(2);
    expect(countPrices({ a: {}, b: { RE85: entry(1.2) } })).toBe(1);
  });
});

describe('mergeLiveSnapshot', () => {
  it('keeps a just-submitted station price when a stale edge snapshot omits it', () => {
    const now = Date.parse('2026-12-28T18:01:00Z');
    const current: LivePrices = {
      st1: { '95E10': entry(2.079, '2026-12-28T18:00:40Z') },
      neste: { '95E10': entry(2.089, '2026-12-28T18:00:55Z') },
    };
    const staleSnapshot: LivePrices = {
      neste: { '95E10': entry(2.089, '2026-12-28T18:00:55Z') },
    };
    const recent = new Map<string, number>([['st1', now - 20_000]]);
    const merged = mergeLiveSnapshot(current, staleSnapshot, recent, now);
    expect(merged.st1?.['95E10']?.price).toBe(2.079);
    expect(merged.neste?.['95E10']?.price).toBe(2.089);
  });

  it('keeps newer local price over older cached snapshot price, and accepts newer server price', () => {
    const now = Date.parse('2026-12-28T18:02:00Z');
    const current: LivePrices = {
      st1: { '95E10': entry(2.079, '2026-12-28T18:01:30Z') },
    };
    const olderIncoming: LivePrices = {
      st1: { '95E10': entry(1.999, '2026-12-28T18:00:00Z') },
    };
    const newerIncoming: LivePrices = {
      st1: { '95E10': entry(2.099, '2026-12-28T18:01:55Z') },
    };
    expect(mergeLiveSnapshot(current, olderIncoming, new Map(), now).st1?.['95E10']?.price).toBe(2.079);
    expect(mergeLiveSnapshot(current, newerIncoming, new Map(), now).st1?.['95E10']?.price).toBe(2.099);
  });
});
