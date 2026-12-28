import { describe, expect, it } from 'vitest';
import { DEFAULT_CARS, DEFAULT_LOYALTY_WALLET } from '../data/finlandStations';
import type { FuelType, PriceEntry, Station } from '../types/fuel';
import { analyzePriceHikeRadar, evaluateStations, haversineKm, usualPrice } from './fuelMath';
import { findPriceAlerts, unseenAlerts } from './priceAlerts';
import { loadStations } from '../data/stationStore';

const STATIONS = await loadStations();

const HELSINKI = { lat: 60.1699, lng: 24.9384 };
const OULU = { lat: 65.0121, lng: 25.4651 };
const TUESDAY = new Date('2026-12-22T15:00:00Z');
const hoursBefore = (hours: number) => new Date(TUESDAY.getTime() - hours * 3_600_000).toISOString();

interface TestPrice {
  near: { lat: number; lng: number };
  price: number;
  previous?: number;
  hoursOld?: number;
  fuel?: FuelType;
  extra?: Partial<PriceEntry>;
}

/** Real stations without prices, except the nearest ones to the given places. */
function stationsWith(prices: TestPrice[]): { stations: Station[]; ids: string[] } {
  const used = new Map<string, Station>();
  const ids = prices.map(({ near, price, previous = price, hoursOld = 1, fuel = '95E10', extra }) => {
    const station = STATIONS.filter((s) => !used.has(s.id)).reduce((a, b) =>
      haversineKm(near.lat, near.lng, a.lat, a.lng) <= haversineKm(near.lat, near.lng, b.lat, b.lng) ? a : b
    );
    const entry: PriceEntry = {
      price,
      previousPrice: previous,
      updatedAt: hoursBefore(hoursOld),
      reportId: 1,
      confirmations: 2,
      flags: 0,
      photoVerified: true,
      gpsVerified: true,
      source: 'community',
      ...extra,
    };
    used.set(station.id, { ...station, prices: { [fuel]: entry } });
    return station.id;
  });
  return { stations: STATIONS.map((s) => used.get(s.id) ?? s), ids };
}

const evaluate = (stations: Station[], userLocation = HELSINKI) =>
  evaluateStations({
    stations,
    fuelType: '95E10',
    car: DEFAULT_CARS[0],
    wallet: DEFAULT_LOYALTY_WALLET,
    userLocation,
    pureWalletMath: true,
  });

describe('analyzePriceHikeRadar', () => {
  it('does not call the rest of Finland local', () => {
    const { stations } = stationsWith([
      { near: HELSINKI, price: 2.05 },
      { near: OULU, price: 1.9, previous: 1.8 },
      { near: OULU, price: 1.92, previous: 1.8 },
    ]);
    const radar = analyzePriceHikeRadar(evaluate(stations), [], 30, 'en', TUESDAY);
    expect(radar.hasLiveData).toBe(false);
    expect(radar.localMedianNow).toBe(0);
    expect(radar.spikingStations).toEqual([]);
  });

  it('forgets a rise after a day', () => {
    const rises = (hoursOld: number) => {
      const { stations } = stationsWith([
        { near: HELSINKI, price: 2.05, previous: 1.93, hoursOld },
        { near: HELSINKI, price: 2.06, previous: 1.94, hoursOld },
        { near: HELSINKI, price: 1.95, hoursOld },
      ]);
      return analyzePriceHikeRadar(evaluate(stations), [], 30, 'en', TUESDAY).spikingStations.length;
    };
    expect(rises(3)).toBe(2);
    expect(rises(30)).toBe(0);
  });

  it('promises no cents when no rise has been seen', () => {
    const { stations } = stationsWith([
      { near: HELSINKI, price: 1.95 },
      { near: HELSINKI, price: 1.96 },
      { near: HELSINKI, price: 1.97 },
    ]);
    const history = ['2026-12-20', '2026-12-21'].map((dateIso) => ({
      dayLabel: '',
      weekday: '',
      dayOfWeek: 0,
      dateIso,
      avgPrice: 1.96,
      minPrice: 1.95,
      maxPrice: 1.97,
      isHikeDay: false,
    }));
    for (const lang of ['en', 'fi'] as const) {
      const radar = analyzePriceHikeRadar(evaluate(stations), history, 30, lang, TUESDAY);
      expect(radar.verdict).toBe('fill_now');
      expect(radar.avgSpikeCents).toBe(0);
      expect(radar.summary).not.toMatch(/10–14/);
    }
  });
});

describe('usualPrice', () => {
  const { stations } = stationsWith([
    { near: HELSINKI, price: 2.0 },
    { near: HELSINKI, price: 2.1 },
    { near: OULU, price: 1.8 },
    { near: OULU, price: 1.7, fuel: 'diesel' },
  ]);

  it('is the median nearby, or of all Finland when there are too few prices nearby', () => {
    expect(usualPrice(stations, '95E10', HELSINKI)).toBeCloseTo(2.05, 3);
    expect(usualPrice(stations, '95E10', OULU)).toBe(2.0);
  });

  it('keeps fuels apart and is 0 when nobody has reported one', () => {
    expect(usualPrice(stations, 'diesel', HELSINKI)).toBe(1.7);
    expect(usualPrice(stations, 'RE85', HELSINKI)).toBe(0);
  });
});

describe('findPriceAlerts', () => {
  const settings = {
    hikeContagionEnabled: true,
    targetPriceEnabled: true,
    targetEffectivePriceByFuel: { '95E10': 1.9, '98E5': 1.9, diesel: 1.9, RE85: 1.3, HVO: 1.92, CNG: 1.55, LPO: 1.35, EV: 0.35 },
    targetRadiusKm: 15,
    localLowAlertEnabled: true,
    browserNotificationsEnabled: false,
  };
  const day = (dateIso: string, minPrice: number) => ({
    dayLabel: '',
    weekday: '',
    dayOfWeek: 0,
    dateIso,
    avgPrice: minPrice + 0.03,
    minPrice,
    maxPrice: minPrice + 0.06,
    isHikeDay: false,
  });

  const find = (prices: TestPrice[], options: Partial<Parameters<typeof findPriceAlerts>[0]> = {}) => {
    const { stations, ids } = stationsWith(prices);
    const evaluated = evaluate(stations);
    const alerts = findPriceAlerts({
      evaluated,
      radar: analyzePriceHikeRadar(evaluated, [], 30, 'en', TUESDAY),
      localHistory: [],
      settings,
      fuelType: '95E10',
      lang: 'en',
      now: TUESDAY,
      ...options,
    });
    return { alerts, ids };
  };
  const kinds = (alerts: { id: string }[]) => alerts.map((a) => a.id.split('|')[0]);

  it('tells about the cheapest station under the target', () => {
    const { alerts, ids } = find([
      { near: HELSINKI, price: 1.899 },
      { near: HELSINKI, price: 1.879 },
      { near: HELSINKI, price: 1.95 },
    ]);
    expect(kinds(alerts)).toEqual(['target']);
    expect(alerts[0].stationId).toBe(ids[1]);
    expect(alerts[0].message).toContain('1.879');
  });

  it('is quiet about prices that are old, far away or above the target, and when switched off', () => {
    expect(find([{ near: HELSINKI, price: 1.88, hoursOld: 30 }]).alerts).toEqual([]);
    expect(find([{ near: OULU, price: 1.88 }]).alerts).toEqual([]);
    expect(find([{ near: HELSINKI, price: 1.91 }]).alerts).toEqual([]);
    const off = { ...settings, targetPriceEnabled: false };
    expect(find([{ near: HELSINKI, price: 1.88 }], { settings: off }).alerts).toEqual([]);
  });

  it('warns once a day about rising prices', () => {
    const rising = [
      { near: HELSINKI, price: 2.05, previous: 1.95 },
      { near: HELSINKI, price: 2.06, previous: 1.96 },
      { near: HELSINKI, price: 1.96 },
    ];
    const { alerts } = find(rising);
    expect(kinds(alerts)).toEqual(['hike']);
    expect(find([...rising, { near: HELSINKI, price: 2.07, previous: 1.96 }]).alerts[0].id).toBe(alerts[0].id);
    const off = { ...settings, hikeContagionEnabled: false };
    expect(find(rising, { settings: off }).alerts).toEqual([]);
  });

  it('tells about a price below every earlier day, once there are enough days to compare with', () => {
    const prices = [
      { near: HELSINKI, price: 1.92 },
      { near: HELSINKI, price: 1.99 },
    ];
    const history = [day('2026-12-18', 1.96), day('2026-12-19', 1.95), day('2026-12-21', 1.94)];
    const { alerts, ids } = find(prices, { localHistory: [...history, day('2026-12-22', 1.92)] });
    expect(kinds(alerts)).toEqual(['low']);
    expect(alerts[0].stationId).toBe(ids[0]);
    expect(find(prices, { localHistory: history.slice(1) }).alerts).toEqual([]);
    expect(find(prices, { localHistory: [...history, day('2026-12-20', 1.9)] }).alerts).toEqual([]);
  });

  it('does not tell about the same price twice', () => {
    const history = [day('2026-12-18', 1.96), day('2026-12-19', 1.95), day('2026-12-21', 1.94)];
    const { alerts } = find([{ near: HELSINKI, price: 1.88 }, { near: HELSINKI, price: 1.99 }], {
      localHistory: history,
    });
    expect(kinds(alerts)).toEqual(['target']);
    expect(unseenAlerts(alerts, [])).toEqual(alerts);
    expect(unseenAlerts(alerts, [alerts[0].id])).toEqual([]);
  });
});
