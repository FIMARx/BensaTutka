import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CARS,
  DEFAULT_LOYALTY_WALLET,
  FINLAND_HUBS,
  INITIAL_FINLAND_STATIONS,
} from '../data/finlandStations';
import type { CarProfile, CycleDayPoint, LoyaltyWallet, Station } from '../types/fuel';
import {
  analyzePriceHikeRadar,
  calculateLoyaltyDiscount,
  evaluateAntiTroll,
  evaluateStations,
  findBeatenCheaperSign,
} from './fuelMath';

const TEST_WALLET_ALL_ON: LoyaltyWallet = {
  ...DEFAULT_LOYALTY_WALLET,
  st1WayEnabled: true,
  nesteAppEnabled: true,
  kPlussaEnabled: true,
  abcMobileEnabled: true,
  sBonusPercent: 4,
  sMaksutapaetu: true,
};

const TEST_CAR_98: CarProfile = {
  ...DEFAULT_CARS[0],
  fuelType: '98E5',
  consumptionPer100km: 8.8,
  tankLiters: 63,
  typicalFillLiters: 52,
  hourlyTimeValueEur: 12,
};

/** Test-only fixture builder adding deterministic prices to real OSM stations (never shipped in app data). */
function withTestPrices(stations: Station[], includeTroll = false): Station[] {
  const nowIso = new Date().toISOString();
  let planted = false;
  return stations.map((s, idx) => {
    const brandDelta = s.brand === 'Neste' || s.brand === 'ABC' ? 0.015 : -0.008;
    const jitter = (((idx * 7 + 3) % 13) - 6) * 0.005;
    const isTroll = includeTroll && !planted && s.city === 'Helsinki';
    if (isTroll) planted = true;
    const p95 = isTroll ? 1.199 : Number((1.755 + brandDelta + jitter).toFixed(3));
    const p98 = isTroll ? 1.249 : Number((p95 + 0.088).toFixed(3));
    const entry = (price: number) => ({
      price,
      previousPrice: Number((price + 0.01).toFixed(3)),
      updatedAt: nowIso,
      reporter: isTroll ? 'troll_test' : 'test_driver',
      reporterTrust: isTroll ? 22 : 90,
      confirmations: isTroll ? 0 : 3,
      flags: isTroll ? 3 : 0,
      photoVerified: !isTroll,
      gpsVerified: !isTroll,
      source: 'community' as const,
    });
    return {
      ...s,
      prices: {
        '95E10': entry(p95),
        '98E5': entry(p98),
      },
    };
  });
}

const TEST_HISTORY: CycleDayPoint[] = [
  { dayLabel: '19.12.', weekday: 'Sat', dayOfWeek: 6, dateIso: '2026-12-19', avgPrice: 1.78, minPrice: 1.74, maxPrice: 1.82, isHikeDay: false },
  { dayLabel: '20.12.', weekday: 'Sun', dayOfWeek: 0, dateIso: '2026-12-20', avgPrice: 1.75, minPrice: 1.71, maxPrice: 1.79, isHikeDay: false },
];

describe('BensaTutka Nationwide Finland Engines', () => {
  it('loads 1,400+ active Neste, ABC, St1, and SEO stations across Finland with zero Teboil and zero fake prices', () => {
    expect(INITIAL_FINLAND_STATIONS.length).toBeGreaterThan(1400);
    const brands = new Set(INITIAL_FINLAND_STATIONS.map((s) => s.brand));
    expect(brands.has('Neste')).toBe(true);
    expect(brands.has('Neste Express')).toBe(true);
    expect(brands.has('ABC')).toBe(true);
    expect(brands.has('St1')).toBe(true);
    expect(brands.has('SEO')).toBe(true);
    expect(INITIAL_FINLAND_STATIONS.some((s) => /teboil/i.test(s.name))).toBe(false);
    expect(INITIAL_FINLAND_STATIONS.every((s) => Object.keys(s.prices).length === 0)).toBe(true);

    // Unpriced real stations still evaluate distance & route safely with zero fake winners
    const unpricedEval = evaluateStations({
      stations: INITIAL_FINLAND_STATIONS,
      fuelType: '95E10',
      car: DEFAULT_CARS[0],
      wallet: DEFAULT_LOYALTY_WALLET,
      userLocation: { lat: 60.1699, lng: 24.9384 },
    });
    expect(unpricedEval.length).toBe(INITIAL_FINLAND_STATIONS.length);
    expect(unpricedEval.every((e) => !e.hasPrice && !e.isBestDeal)).toBe(true);

    const emptyRadar = analyzePriceHikeRadar(unpricedEval, [], 30);
    expect(emptyRadar.hasLiveData).toBe(false);
    expect(emptyRadar.localMedianNow).toBe(0);
  });

  it('calculates St1 Way, stacked Neste + K-Plussa, real Finnish ABC Tankkausbonus, and instant-only toggle', () => {
    const st1 = calculateLoyaltyDiscount('St1', 1.75, TEST_WALLET_ALL_ON);
    expect(st1.totalDiscountEurPerLiter).toBeCloseTo(0.02, 4);
    expect(st1.labels[0]).toContain('St1 Way');

    const neste = calculateLoyaltyDiscount('Neste', 1.78, TEST_WALLET_ALL_ON);
    expect(neste.totalDiscountEurPerLiter).toBeCloseTo(0.035, 4);
    expect(neste.labels).toHaveLength(2);

    // Real Finnish ABC rule: 5% tier = 5.0 c/L Tankkausbonus + 0.5% * 1.80€ = 0.9 c/L Maksutapaetu => 5.9 c/L
    const abc = calculateLoyaltyDiscount('ABC', 1.8, {
      ...TEST_WALLET_ALL_ON,
      abcMobileEnabled: true,
      sBonusPercent: 5,
      sMaksutapaetu: true,
    });
    expect(abc.totalDiscountEurPerLiter).toBeCloseTo(0.059, 4);

    // Instant pump discounts only: excludes monthly S-Bonus & K-Plussa, keeps Neste App & St1 Way
    const instantAbc = calculateLoyaltyDiscount('ABC', 1.8, {
      ...TEST_WALLET_ALL_ON,
      includeCashbackAndPoints: false,
    });
    expect(instantAbc.totalDiscountEurPerLiter).toBe(0);

    const instantNeste = calculateLoyaltyDiscount('Neste', 1.8, {
      ...TEST_WALLET_ALL_ON,
      includeCashbackAndPoints: false,
    });
    expect(instantNeste.totalDiscountEurPerLiter).toBeCloseTo(0.025, 4);
    expect(instantNeste.labels).toHaveLength(1);
  });

  it('evaluates all 1,500+ stations rapidly and quarantines suspected trolls out of #1', () => {
    const priced = withTestPrices(INITIAL_FINLAND_STATIONS, true);
    const t0 = performance.now();
    const evaluated = evaluateStations({
      stations: priced,
      fuelType: '95E10',
      car: DEFAULT_CARS[0],
      wallet: TEST_WALLET_ALL_ON,
      userLocation: { lat: 60.1699, lng: 24.9384 },
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(200);
    expect(evaluated[0].isBestDeal).toBe(true);
    expect(evaluated[0].antiTroll.status).not.toBe('suspected_troll');

    const troll = evaluated.find((e) => e.antiTroll.status === 'suspected_troll');
    expect(troll).toBeDefined();
    expect(troll!.rank).toBeGreaterThan(evaluated.length - 5);

    const standalone = evaluateAntiTroll(troll!.station, '95E10', priced);
    expect(standalone.status).toBe('suspected_troll');

    // Physical stations must NEVER disappear even when hideSuspectedTrolls is enabled
    const withHideTrolls = evaluateStations({
      stations: priced,
      fuelType: '95E10',
      car: DEFAULT_CARS[0],
      wallet: TEST_WALLET_ALL_ON,
      userLocation: { lat: 60.1699, lng: 24.9384 },
      hideSuspectedTrolls: true,
    });
    expect(withHideTrolls.some((e) => e.station.id === troll!.station.id)).toBe(true);
    expect(withHideTrolls[0].station.id).not.toBe(troll!.station.id);
  });

  it('detects far detour traps where driving burns more than the pump discount saves', () => {
    const priced = withTestPrices(INITIAL_FINLAND_STATIONS);
    const evaluated = evaluateStations({
      stations: priced,
      fuelType: '95E10',
      car: DEFAULT_CARS[0],
      wallet: TEST_WALLET_ALL_ON,
      userLocation: { lat: 60.1699, lng: 24.9384 },
    });

    const traps = evaluated.filter((e) => e.isDetourTrap);
    expect(traps.length).toBeGreaterThan(5);
    expect(traps[0].detourTrapReason).toContain('burns');
  });

  it('finds stations along an active Helsinki -> Tampere highway corridor', () => {
    const priced = withTestPrices(INITIAL_FINLAND_STATIONS);
    const hki = FINLAND_HUBS.find((h) => h.id === 'helsinki')!;
    const tre = FINLAND_HUBS.find((h) => h.id === 'tampere')!;

    const evaluated = evaluateStations({
      stations: priced,
      fuelType: '98E5',
      car: TEST_CAR_98,
      wallet: TEST_WALLET_ALL_ON,
      userLocation: { lat: hki.lat, lng: hki.lng },
      activeRoute: {
        from: hki,
        to: tre,
        coordinates: [
          [hki.lng, hki.lat],
          [24.8357, 60.6309],
          [24.4268, 61.0156],
          [tre.lng, tre.lat],
        ],
        distanceKm: 178,
        durationMin: 125,
        maxDetourKm: 8,
        isLiveOsrm: false,
      },
    });

    expect(evaluated.length).toBeGreaterThan(15);
    expect(evaluated.every((e) => e.onRoute)).toBe(true);
    expect(evaluated[0].isBestDeal).toBe(true);
    expect(evaluated.every((e) => typeof e.routeProgressKm === 'number')).toBe(true);
    expect(evaluated.every((e) => typeof e.routeEtaMinutes === 'number')).toBe(true);
    const maxProg = Math.max(...evaluated.map((e) => e.routeProgressKm ?? 0));
    const minProg = Math.min(...evaluated.map((e) => e.routeProgressKm ?? 999));
    expect(minProg).toBeLessThan(20);
    expect(maxProg).toBeGreaterThan(150);
  });

  it('triggers Fill Now contagion alert when nearby stations jump +12 c/L', () => {
    const priced = withTestPrices(INITIAL_FINLAND_STATIONS);
    const hkiStations = priced.filter((s) => s.city === 'Helsinki').slice(0, 3);
    const spikeIds = new Set(hkiStations.map((s) => s.id));

    const spiked = priced.map((s) => {
      if (spikeIds.has(s.id)) {
        const cur = s.prices['95E10']!;
        return {
          ...s,
          prices: {
            ...s.prices,
            '95E10': {
              ...cur,
              previousPrice: cur.price,
              price: Number((cur.price + 0.12).toFixed(3)),
            },
          },
        };
      }
      return s;
    });

    const evaluated = evaluateStations({
      stations: spiked,
      fuelType: '95E10',
      car: DEFAULT_CARS[0],
      wallet: TEST_WALLET_ALL_ON,
      userLocation: { lat: 60.1699, lng: 24.9384 },
    });

    const radar = analyzePriceHikeRadar(evaluated, TEST_HISTORY, 30);
    expect(radar.hasLiveData).toBe(true);
    expect(radar.verdict).toBe('fill_now');
    expect(radar.spikingStations.length).toBeGreaterThanOrEqual(2);
    expect(radar.holdoutStations.length).toBeGreaterThanOrEqual(2);
    expect(radar.holdoutBestStation).not.toBeNull();
    expect(radar.avgSpikeCents).toBeCloseTo(12, 0);

    const radarFi = analyzePriceHikeRadar(evaluated, TEST_HISTORY, 30, 'fi');
    expect(radarFi.headline).toContain('Hintanousuaalto');
    expect(radarFi.summary).toContain(',');
  });

  it('supports pureWalletMath (zero drive-time charge) and proves why #1 beats cheaper far signs', () => {
    const priced = withTestPrices(INITIAL_FINLAND_STATIONS);
    const pure = evaluateStations({
      stations: priced,
      fuelType: '98E5',
      car: TEST_CAR_98,
      wallet: TEST_WALLET_ALL_ON,
      userLocation: { lat: 60.1699, lng: 24.9384 },
      pureWalletMath: true,
    });

    expect(pure[0].detourTimeCostEur).toBe(0);
    expect(pure[0].trueTotalCostEur).toBeCloseTo(
      pure[0].fillCostEur + pure[0].detourFuelCostEur,
      2
    );

    const beaten = findBeatenCheaperSign(pure[0], pure);
    if (beaten) {
      expect(beaten.netSavedByWinnerEur).toBeGreaterThan(0.15);
      expect(beaten.station.distanceKm).toBeGreaterThan(pure[0].distanceKm);
    }
  });
});
