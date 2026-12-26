import { describe, expect, it } from 'vitest';
import type { EvaluatedStation, Station } from '../types/fuel';
import { computeTownFreshness, resolveTownName, slugifyTown } from './townFreshness';

function mockEval(id: string, city: string, ageHours: number | null): EvaluatedStation {
  const now = Date.parse('2026-12-26T18:00:00Z');
  const ts = ageHours === null ? null : new Date(now - ageHours * 3_600_000).toISOString();
  const station: Station = {
    id,
    name: `St1 ${city}`,
    brand: 'St1',
    address: 'Katu 1',
    city,
    region: 'Keski-Suomi',
    lat: 62.24,
    lng: 25.74,
    prices: {},
    perks: [],
  };
  return {
    station,
    fuelType: '95E10',
    hasPrice: ts !== null,
    priceEntry: ts
      ? {
          price: 1.899,
          previousPrice: 1.899,
          reportId: 1,
          updatedAt: ts,
          checkedAt: ts,
          confirmations: 1,
          flags: 0,
          photoVerified: false,
          gpsVerified: true,
          source: 'community',
        }
      : null,
    pumpPrice: ts ? 1.899 : 0,
    effectivePrice: ts ? 1.899 : 0,
    loyalty: { totalDiscountEurPerLiter: 0, labels: [] },
    distanceKm: 1,
    detourDistanceKm: 2,
    detourMinutes: 2,
    fillCostEur: 90,
    detourFuelCostEur: 0.2,
    detourTimeCostEur: 0,
    trueTotalCostEur: 90.2,
    netSavingsVsLocalMedianEur: 0,
    netSavingsVsNearestEur: 0,
    isDetourTrap: false,
    antiTroll: {
      status: 'verified',
      score: 80,
      localMedian: 1.9,
      medianOf: 'local',
      deviationEur: 0,
      zScore: 0,
      reasons: [],
    },
    rank: 1,
    isBestDeal: false,
  };
}

describe('town freshness engine', () => {
  it('slugifies Finnish towns cleanly and resolves original city name', () => {
    expect(slugifyTown('Jyväskylä')).toBe('jyvaskyla');
    expect(slugifyTown('Seinäjoki')).toBe('seinajoki');
    const stations = [mockEval('s1', 'Jyväskylä', 2).station, mockEval('s2', 'Espoo', 5).station];
    expect(resolveTownName(stations, 'jyvaskyla')).toBe('Jyväskylä');
  });

  it('computes 24h freshness percentage and lists unchecked stations', () => {
    const now = Date.parse('2026-12-26T18:00:00Z');
    const list = [
      mockEval('a', 'Jyväskylä', 3),
      mockEval('b', 'Jyväskylä', 20),
      mockEval('c', 'Jyväskylä', 30),
      mockEval('d', 'Jyväskylä', null),
      mockEval('e', 'Espoo', 1),
    ];
    const f = computeTownFreshness(list, 'jyvaskyla', now);
    expect(f.town).toBe('Jyväskylä');
    expect(f.totalStations).toBe(4);
    expect(f.checkedWithin24h).toBe(2);
    expect(f.percent).toBe(50);
    expect(f.uncheckedIds).toEqual(['c', 'd']);
  });
});
