import { describe, expect, it } from 'vitest';
import type { PriceEntry } from '../types/fuel';
import { applyPriceChanges, countPrices, type LivePrices } from './livePrices';

const entry = (price: number) => ({ price }) as PriceEntry;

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
