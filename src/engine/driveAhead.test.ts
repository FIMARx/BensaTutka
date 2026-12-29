import { describe, expect, it } from 'vitest';
import type { EvaluatedStation } from '../types/fuel';
import { angularDiffDeg, bearingDeg, pickAheadStations, relativeTurnDirection } from './driveAhead';

const ORIGIN = { lat: 60.17, lng: 24.94 };

function makeEval(
  id: string,
  lat: number,
  lng: number,
  cost: number,
  opts: { troll?: boolean; disputed?: boolean; hasPrice?: boolean } = {}
): EvaluatedStation {
  return {
    station: { id, name: id, lat, lng, brand: 'St1', city: 'Helsinki', region: '', address: '', perks: [], prices: {} },
    fuelType: '95E10',
    hasPrice: opts.hasPrice ?? true,
    priceEntry: opts.hasPrice === false ? null : {
      price: 1.9,
      previousPrice: 1.9,
      updatedAt: new Date().toISOString(),
      status: opts.disputed ? 'disputed' : 'ok',
      reportId: 1,
      confirmations: 1,
      flags: 0,
      photoVerified: false,
      gpsVerified: true,
      source: 'community',
    },
    pumpPrice: 1.9,
    effectivePrice: 1.9,
    loyalty: { totalDiscountEurPerLiter: 0, labels: [] },
    distanceKm: 2,
    detourDistanceKm: 4,
    detourMinutes: 4,
    fillCostEur: cost,
    detourFuelCostEur: 0,
    detourTimeCostEur: 0,
    trueTotalCostEur: cost,
    netSavingsVsLocalMedianEur: 1,
    netSavingsVsNearestEur: 1,
    isDetourTrap: false,
    antiTroll: {
      status: opts.troll ? 'suspected_troll' : 'verified',
      score: 80,
      localMedian: 1.95,
      medianOf: 'local',
      deviationEur: -0.05,
      zScore: -1,
      reasons: [],
    },
    rank: 1,
    isBestDeal: false,
  };
}

describe('driveAhead engine', () => {
  it('computes cardinal bearings and shortest angular differences accurately', () => {
    expect(bearingDeg(60.0, 25.0, 61.0, 25.0)).toBeCloseTo(0, 0);
    expect(bearingDeg(60.0, 25.0, 60.0, 26.0)).toBeCloseTo(90, 0);
    expect(bearingDeg(60.0, 25.0, 59.0, 25.0)).toBeCloseTo(180, 0);
    expect(angularDiffDeg(350, 10)).toBeCloseTo(20, 5);
    expect(angularDiffDeg(0, 180)).toBeCloseTo(180, 5);
  });

  it('prefers stations ahead along current heading while excluding trolls and disputed prices', () => {
    const northAhead = makeEval('north-ahead', 60.22, 24.94, 95);
    const northEastAhead = makeEval('ne-ahead', 60.21, 24.98, 92);
    const southBehindCheaper = makeEval('south-behind', 60.12, 24.94, 88);
    const trollAhead = makeEval('troll', 60.20, 24.94, 70, { troll: true });
    const disputedAhead = makeEval('disputed', 60.20, 24.94, 75, { disputed: true });

    const picks = pickAheadStations(
      [southBehindCheaper, northAhead, northEastAhead, trollAhead, disputedAhead],
      ORIGIN,
      0, // Heading due North
      3
    );

    expect(picks.map((p) => p.item.station.id)).toEqual([
      'ne-ahead',
      'north-ahead',
      'south-behind',
    ]);
    expect(picks[0].isAhead).toBe(true);
    expect(picks[1].isAhead).toBe(true);
    expect(picks[2].isAhead).toBe(false);
  });

  it('formats relative turn directions in Finnish and English', () => {
    expect(relativeTurnDirection(0, 5, 'fi')).toBe('Suoraan edessä');
    expect(relativeTurnDirection(0, 40, 'fi')).toBe('Edessä oikealla');
    expect(relativeTurnDirection(0, 320, 'en')).toBe('Ahead left');
    expect(relativeTurnDirection(null, 40, 'en')).toBe('Nearby');
  });
});
