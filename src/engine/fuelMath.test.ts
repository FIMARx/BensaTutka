import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CARS,
  DEFAULT_LOYALTY_WALLET,
  FINLAND_HUBS,
} from '../data/finlandStations';
import { isCngOnlyStation, type CarProfile, type CycleDayPoint, type LoyaltyWallet, type PriceEntry, type Station } from '../types/fuel';
import {
  analyzePriceHikeRadar,
  calculateLoyaltyDiscount,
  evaluateAntiTroll,
  evaluateStations,
  findBeatenCheaperSign,
  nearbyLimitKm,
} from './fuelMath';
import { applyEvChargeMode, supportsEvChargeMode } from '../services/evChargersDb';
import { loadStations } from '../data/stationStore';

const STATIONS = await loadStations();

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
      reportId: 1,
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
    expect(STATIONS.length).toBeGreaterThan(1400);
    const brands = new Set(STATIONS.map((s) => s.brand));
    expect(brands.has('Neste')).toBe(true);
    expect(brands.has('Neste Express')).toBe(true);
    expect(brands.has('ABC')).toBe(true);
    expect(brands.has('St1')).toBe(true);
    expect(brands.has('SEO')).toBe(true);
    expect(STATIONS.some((s) => /teboil/i.test(s.name))).toBe(false);
    expect(STATIONS.every((s) => Object.keys(s.prices).length === 0)).toBe(true);

    // Unpriced real stations still evaluate distance & route safely with zero fake winners,
    // and CNG-only biogas stations (e.g. Gasum) are excluded from 95E10 petrol results.
    const expectedNonCng = STATIONS.filter((s) => !isCngOnlyStation(s)).length;
    expect(expectedNonCng).toBeLessThan(STATIONS.length);
    const unpricedEval = evaluateStations({
      stations: STATIONS,
      fuelType: '95E10',
      car: DEFAULT_CARS[0],
      wallet: DEFAULT_LOYALTY_WALLET,
      userLocation: { lat: 60.1699, lng: 24.9384 },
    });
    expect(unpricedEval.length).toBe(expectedNonCng);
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
    const priced = withTestPrices(STATIONS, true);
    const evaluate = () =>
      evaluateStations({
        stations: priced,
        fuelType: '95E10',
        car: DEFAULT_CARS[0],
        wallet: TEST_WALLET_ALL_ON,
        userLocation: { lat: 60.1699, lng: 24.9384 },
      });
    const timed = () => {
      const t0 = performance.now();
      evaluate();
      return performance.now() - t0;
    };
    const evaluated = evaluate();

    // The best of three, because other programs can slow down any single run
    expect(Math.min(timed(), timed(), timed())).toBeLessThan(200);
    expect(evaluated[0].isBestDeal).toBe(true);
    expect(evaluated[0].antiTroll.status).not.toBe('suspected_troll');

    const troll = evaluated.find((e) => e.antiTroll.status === 'suspected_troll');
    expect(troll).toBeDefined();
    expect(troll!.rank).toBeGreaterThan(evaluated.length - 5);

    const standalone = evaluateAntiTroll(troll!.station, '95E10', priced);
    expect(standalone.status).toBe('suspected_troll');

    // The station itself stays in the list, but never first
    expect(evaluated.some((e) => e.station.id === troll!.station.id)).toBe(true);
    expect(evaluated[0].station.id).not.toBe(troll!.station.id);
  });

  it('detects far detour traps where driving burns more than the pump discount saves', () => {
    const priced = withTestPrices(STATIONS);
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
    const priced = withTestPrices(STATIONS);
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
    const priced = withTestPrices(STATIONS);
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
    const priced = withTestPrices(STATIONS);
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

const HELSINKI = { lat: 60.17, lng: 24.94 };

/** A station `km` north of Helsinki. */
function stationAt(id: string, km: number, price?: Partial<PriceEntry>): Station {
  const entry = price && {
    price: 2.05,
    previousPrice: price.price ?? 2.05,
    updatedAt: new Date().toISOString(),
    reportId: 1,
    confirmations: 0,
    flags: 0,
    photoVerified: false,
    gpsVerified: false,
    source: 'community' as const,
    ...price,
  };
  return {
    id,
    name: `Station ${id}`,
    brand: 'SEO',
    city: 'Helsinki',
    region: 'Uusimaa',
    address: 'Helsinki',
    lat: HELSINKI.lat + km / 111.2,
    lng: HELSINKI.lng,
    perks: [],
    prices: entry ? { '95E10': entry } : {},
  };
}

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

describe('trust in a reported price', () => {
  const neighbours = [1, 2, 3].map((km) => stationAt(`n${km}`, km, {}));
  const assess = (price: Partial<PriceEntry>, others = neighbours, lang: 'fi' | 'en' = 'en') => {
    const station = stationAt('x', 0, price);
    return evaluateAntiTroll(station, '95E10', [station, ...others], lang);
  };

  it('does not call an honest report fake because it is old', () => {
    expect(assess({ updatedAt: hoursAgo(60) }).status).toBe('caution');
    expect(assess({ gpsVerified: true }).status).toBe('verified');
  });

  it('still suspects a price far below the others, old or new', () => {
    expect(assess({ price: 1.75 }).status).toBe('suspected_troll');
    expect(assess({ price: 1.75, updatedAt: hoursAgo(60) }).status).toBe('suspected_troll');
    expect(assess({ flags: 3 }).status).toBe('suspected_troll');
  });

  it('does not quarantine realistic Finnish price drops reported manually without GPS', () => {
    // Mirrors a real 10–15 c/L cheaper manual report (e.g. 1.942 vs 2.048 nearby)
    expect(assess({ price: 1.942 }).status).not.toBe('suspected_troll');
    expect(assess({ price: 1.90 }).status).not.toBe('suspected_troll');

    // Fresh nearby prices take precedence over week-old stale prices when scoring
    const staleOld = [1, 2, 3, 4].map((km) =>
      stationAt(`old${km}`, km, { price: 2.099, updatedAt: hoursAgo(168) })
    );
    const freshNearby = [5, 6, 7].map((km) =>
      stationAt(`fresh${km}`, km, { price: 1.96, updatedAt: hoursAgo(2) })
    );
    const res = assess({ price: 1.942 }, [...staleOld, ...freshNearby]);
    expect(res.status).not.toBe('suspected_troll');
    expect(res.localMedian).toBeCloseTo(1.96, 2);
  });

  it('accepts every price that the server accepts', () => {
    const around = (price: number) => [1, 2, 3].map((km) => stationAt(`n${km}`, km, { price }));
    expect(assess({ price: 3.49, gpsVerified: true }, around(3.48)).status).toBe('verified');
    expect(assess({ price: 1.5, gpsVerified: true }, around(1.51)).status).toBe('verified');
    expect(assess({ price: 1.499, gpsVerified: true }, around(1.51)).status).toBe('suspected_troll');
  });

  it('says what the price was compared with, and compares with nothing when there is nothing', () => {
    expect(assess({}).medianOf).toBe('local');
    const far = stationAt('far', 500, { price: 2.1 });
    expect(assess({ price: 2.0 }, [far])).toMatchObject({ medianOf: 'national', deviationEur: -0.1 });
    expect(assess({ price: 1.6, gpsVerified: true }, [])).toMatchObject({
      medianOf: null,
      deviationEur: 0,
      status: 'verified',
    });
  });

  it('gives its reasons in the language of the driver', () => {
    const { reasons } = assess({ price: 1.75, updatedAt: hoursAgo(60) }, neighbours, 'fi');
    expect(reasons[0]).toBe('30,0 snt/L alle lähialueen mediaanin (2,050 €/L).');
    expect(reasons.join(' ')).not.toMatch(/report|driver|median /i);
  });
});

describe('the best deal', () => {
  const evaluate = (stations: Station[]) =>
    evaluateStations({
      stations,
      fuelType: '95E10',
      car: DEFAULT_CARS[0],
      wallet: DEFAULT_LOYALTY_WALLET,
      userLocation: HELSINKI,
    });
  const best = (stations: Station[]) => evaluate(stations).find((e) => e.isBestDeal)?.station.id;

  it('is a station that is near, or nothing', () => {
    expect(best([stationAt('empty', 2), stationAt('near', 5, {}), stationAt('far', 150, { price: 1.9 })])).toBe('near');
    expect(best([stationAt('empty', 2), stationAt('far', 150, { price: 1.9 })])).toBeUndefined();
  });

  it('is never a price that is older than three days', () => {
    const old = stationAt('old', 2, { price: 1.6, updatedAt: hoursAgo(73) });
    expect(best([old, stationAt('fresh', 5, {})])).toBe('fresh');
    expect(best([old])).toBeUndefined();
    expect(best([stationAt('ok', 2, { price: 1.6, updatedAt: hoursAgo(71) })])).toBe('ok');
    expect(best([stationAt('rechecked', 2, { price: 1.6, updatedAt: hoursAgo(90), checkedAt: hoursAgo(2) })])).toBe(
      'rechecked'
    );
  });

  it('is never a disputed price', () => {
    const disputed = stationAt('doubtful', 2, { price: 1.6, status: 'disputed' });
    expect(best([disputed, stationAt('ok', 5, {})])).toBe('ok');
    expect(best([disputed])).toBeUndefined();
  });

  it('may be further away where even the nearest station is far', () => {
    const lapland = [stationAt('empty', 50), stationAt('next', 65, {}), stationAt('far', 150, {})];
    expect(best(lapland)).toBe('next');
    expect(nearbyLimitKm(evaluate(lapland))).toBeGreaterThan(80);
    expect(nearbyLimitKm([])).toBe(30);
  });
});

describe('EV fast-charging evaluation (Digitraffic AFIR feed)', () => {
  const evCharger = (id: string, km: number, price: number, brand: Station['brand'] = 'Other'): Station => ({
    id,
    name: `Charger ${id}`,
    brand,
    city: 'Helsinki',
    region: 'Uusimaa',
    address: 'Helsinki',
    lat: HELSINKI.lat + km / 111.2,
    lng: HELSINKI.lng,
    perks: ['ev_fast', '24_7'],
    evMaxKw: 150,
    evConnectors: 4,
    isEvFeed: true,
    prices: {
      EV: {
        price,
        previousPrice: price,
        updatedAt: new Date().toISOString(),
        checkedAt: new Date().toISOString(),
        status: 'ok',
        reportId: null,
        confirmations: 3,
        flags: 0,
        photoVerified: false,
        gpsVerified: true,
        source: 'station_feed',
      },
    },
  });

  it('keeps sub-0.50 €/kWh prices unclamped, marks AFIR feed verified, and skips petrol-only cards', () => {
    const evCar = { ...DEFAULT_CARS[0], fuelType: 'EV' as const, consumptionPer100km: 18, tankLiters: 75, typicalFillLiters: 50 };
    const chargers = [
      evCharger('ev-evenli', 2, 0.201, 'Other'),
      evCharger('ev-st1', 2, 0.32, 'St1'),
      evCharger('ev-abc', 2, 0.31, 'ABC'),
      evCharger('ev-recharge', 3, 0.39, 'Other'),
    ];
    const res = evaluateStations({
      stations: chargers,
      fuelType: 'EV',
      car: evCar,
      wallet: { ...DEFAULT_LOYALTY_WALLET, st1WayEnabled: true, st1WayCentsPerLiter: 2, abcMobileEnabled: true, sBonusPercent: 5 },
      userLocation: HELSINKI,
    });
    const evenli = res.find((e) => e.station.id === 'ev-evenli')!;
    const st1 = res.find((e) => e.station.id === 'ev-st1')!;
    const abc = res.find((e) => e.station.id === 'ev-abc')!;

    expect(evenli.effectivePrice).toBeCloseTo(0.201, 3);
    expect(evenli.antiTroll.status).toBe('verified');
    expect(evenli.antiTroll.score).toBe(98);
    // St1 Way petrol card should NOT discount EV charging
    expect(st1.loyalty.totalDiscountEurPerLiter).toBe(0);
    expect(st1.effectivePrice).toBeCloseTo(0.32, 3);
    // ABC S-Bonus % DOES apply to ABC-lataus
    expect(abc.loyalty.totalDiscountEurPerLiter).toBeGreaterThan(0);
    expect(abc.effectivePrice).toBeLessThan(0.31);
  });

  it('projects DC vs AC charging modes cleanly and filters incompatible hubs', () => {
    const dualHub: Station = {
      ...evCharger('ev-dual', 2, 0.36, 'ABC'),
      evDcPriceEur: 0.36,
      evAcPriceEur: 0.22,
      evAcMaxKw: 22,
      evAcConnectors: 6,
      evSyncedAt: '2026-12-29T12:00:00Z',
    };
    const dcOnlyHub: Station = {
      ...evCharger('ev-dc-only', 3, 0.31, 'St1'),
      evDcPriceEur: 0.31,
      evSyncedAt: '2026-12-29T12:00:00Z',
    };
    const acOnlyHub: Station = {
      ...evCharger('ev-ac-only', 1, 0.19, 'Other'),
      evMaxKw: undefined,
      evConnectors: undefined,
      evDcPriceEur: undefined,
      evAcPriceEur: 0.19,
      evAcMaxKw: 22,
      evAcConnectors: 4,
      evSyncedAt: '2026-12-29T12:00:00Z',
    };

    expect(supportsEvChargeMode(dualHub, 'DC')).toBe(true);
    expect(supportsEvChargeMode(dualHub, 'AC')).toBe(true);
    expect(supportsEvChargeMode(dcOnlyHub, 'AC')).toBe(false);
    expect(supportsEvChargeMode(acOnlyHub, 'DC')).toBe(false);
    expect(supportsEvChargeMode(acOnlyHub, 'AC')).toBe(true);

    const dcProjected = applyEvChargeMode([dualHub, dcOnlyHub, acOnlyHub], {}, 'DC');
    expect(dcProjected.map((s) => s.id)).toEqual(['ev-dual', 'ev-dc-only']);
    expect(dcProjected.find((s) => s.id === 'ev-dual')?.prices.EV?.price).toBe(0.36);

    const acProjected = applyEvChargeMode([dualHub, dcOnlyHub, acOnlyHub], {}, 'AC');
    expect(acProjected.map((s) => s.id)).toEqual(['ev-dual', 'ev-ac-only']);
    expect(acProjected.find((s) => s.id === 'ev-dual')?.prices.EV?.price).toBe(0.22);
    expect(acProjected.find((s) => s.id === 'ev-ac-only')?.prices.EV?.price).toBe(0.19);
  });

  it('includes nationwide verified MPÖ (motor fuel oil) stations when LPO is selected', () => {
    const lpoStations = evaluateStations({
      stations: STATIONS,
      fuelType: 'LPO',
      car: { ...DEFAULT_CARS[0], fuelType: 'LPO' },
      wallet: DEFAULT_LOYALTY_WALLET,
      userLocation: HELSINKI,
    });
    expect(lpoStations.length).toBeGreaterThan(400);
  });

  it('includes EV start/time fees in true session cost and applies EV promo codes per operator', () => {
    const evCar = {
      ...DEFAULT_CARS[0],
      fuelType: 'EV' as const,
      evChargeType: 'DC' as const,
      consumptionPer100km: 18,
      tankLiters: 75,
      typicalFillLiters: 40,
    };

    const lidlHub: Station = {
      ...evCharger('ev-lidl', 2, 0.30, 'Other'),
      name: 'Lidl Kamppi',
      evOperator: 'Lidl',
      evMaxKw: 60,
    };
    const feeHub: Station = {
      ...evCharger('ev-fee', 2, 0.25, 'Other'),
      name: 'eParking City',
      evOperator: 'eParking',
      evMaxKw: 50,
      evDcStartFeeEur: 1.5,
      evDcTimeFeeEurMin: 0.08,
      evDcTimeFreeMin: 0,
    };
    const overtimeOnlyHub: Station = {
      ...evCharger('ev-neste-dc', 2, 0.29, 'Neste'),
      name: 'Neste Lataus',
      evOperator: 'Neste Lataus',
      evMaxKw: 200,
      evDcTimeFeeEurMin: 0.2,
      evDcTimeFreeMin: 45,
    };

    // 1. Without promo: overtimeOnlyHub (~18 min DC < 45 min grace => 0 € extra fee) beats feeHub (1.50 € start + ~67 min * 0.08 €)!
    const noPromo = evaluateStations({
      stations: [lidlHub, feeHub, overtimeOnlyHub],
      fuelType: 'EV',
      car: evCar,
      wallet: DEFAULT_LOYALTY_WALLET,
      userLocation: HELSINKI,
    });
    const feeEval = noPromo.find((e) => e.station.id === 'ev-fee')!;
    const nesteEval = noPromo.find((e) => e.station.id === 'ev-neste-dc')!;
    expect(feeEval.evStartFeeEur).toBe(1.5);
    expect(feeEval.evTimeFeeCostEur).toBeGreaterThan(0);
    expect(feeEval.fillCostEur).toBeGreaterThan(0.25 * 40 + 1.5);
    expect(nesteEval.evPowerKw).toBe(200);
    expect(nesteEval.evTimeFeeCostEur).toBeUndefined();
    expect(nesteEval.fillCostEur).toBeCloseTo(0.29 * 40, 2);
    expect(noPromo[0].station.id).toBe('ev-neste-dc');

    // 2. With Lidl Plus -30% promo enabled: Lidl drops from 0.30 -> 0.21 €/kWh and wins #1 without affecting Neste
    const withLidlPromo = evaluateStations({
      stations: [lidlHub, feeHub, overtimeOnlyHub],
      fuelType: 'EV',
      car: evCar,
      wallet: {
        ...DEFAULT_LOYALTY_WALLET,
        evPromoEnabled: true,
        evPromoOperator: 'Lidl',
        evPromoDiscountPercent: 30,
        evPromoLabel: 'Lidl Plus',
      },
      userLocation: HELSINKI,
    });
    const lidlEval = withLidlPromo.find((e) => e.station.id === 'ev-lidl')!;
    const nestePromoEval = withLidlPromo.find((e) => e.station.id === 'ev-neste-dc')!;
    expect(lidlEval.effectivePrice).toBeCloseTo(0.21, 3);
    expect(lidlEval.loyalty.labels[0]).toContain('Lidl Plus -30%');
    expect(nestePromoEval.loyalty.totalDiscountEurPerLiter).toBe(0);
    expect(withLidlPromo[0].station.id).toBe('ev-lidl');
  });
});
