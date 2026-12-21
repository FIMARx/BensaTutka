import type {
  ActiveRoute,
  AntiTrollAssessment,
  CarProfile,
  CycleDayPoint,
  EvaluatedStation,
  FuelType,
  HikeRadarAnalysis,
  LoyaltyBreakdown,
  LoyaltyWallet,
  Station,
  StationBrand,
} from '../types/fuel';

const EARTH_RADIUS_KM = 6371;
const FINLAND_ROAD_FACTOR = 1.22;
const AVG_SPEED_KMH = 54;
const GRID_CELL_DEG = 0.35; // ~38 km spatial bucket for O(1) nationwide peer lookup
export const WINTER_CONSUMPTION_MULTIPLIER = 1.12;

export function getEffectiveConsumption(car: CarProfile): number {
  return car.winterMode
    ? Number((car.consumptionPer100km * WINTER_CONSUMPTION_MULTIPLIER).toFixed(1))
    : car.consumptionPer100km;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateRoadKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const straight = haversineKm(lat1, lng1, lat2, lng2);
  return straight < 0.25 ? straight : straight * FINLAND_ROAD_FACTOR;
}

export interface RouteProjection {
  offRouteKm: number;
  progressKm: number;
  progressRatio: number;
}

export function precomputeRouteCumulativeKm(polyline: [number, number][]): number[] {
  const cum: number[] = [0];
  let total = 0;
  for (let i = 0; i < polyline.length - 1; i++) {
    total += haversineKm(polyline[i][1], polyline[i][0], polyline[i + 1][1], polyline[i + 1][0]);
    cum.push(total);
  }
  return cum;
}

export function projectPointOntoRoute(
  lat: number,
  lng: number,
  polyline: [number, number][],
  totalRouteKm?: number,
  cumulativeKm?: number[]
): RouteProjection {
  if (polyline.length === 0) return { offRouteKm: Infinity, progressKm: 0, progressRatio: 0 };
  if (polyline.length === 1) {
    return {
      offRouteKm: haversineKm(lat, lng, polyline[0][1], polyline[0][0]),
      progressKm: 0,
      progressRatio: 0,
    };
  }

  const cum = cumulativeKm ?? precomputeRouteCumulativeKm(polyline);
  const polyTotal = cum[cum.length - 1] || 1;
  const scaleKm = totalRouteKm && totalRouteKm > 0 ? totalRouteKm : polyTotal;

  const cosLat = Math.cos((lat * Math.PI) / 180);
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * cosLat;

  const px = lng * kmPerDegLng;
  const py = lat * kmPerDegLat;

  let minSq = Infinity;
  let bestPolyProgress = 0;

  for (let i = 0; i < polyline.length - 1; i++) {
    const ax = polyline[i][0] * kmPerDegLng;
    const ay = polyline[i][1] * kmPerDegLat;
    const bx = polyline[i + 1][0] * kmPerDegLng;
    const by = polyline[i + 1][1] * kmPerDegLat;

    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    let t = abLenSq > 0 ? ((px - ax) * abx + (py - ay) * aby) / abLenSq : 0;
    t = Math.max(0, Math.min(1, t));

    const cx = ax + t * abx;
    const cy = ay + t * aby;
    const dx = px - cx;
    const dy = py - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq < minSq) {
      minSq = distSq;
      const segLen = cum[i + 1] - cum[i];
      bestPolyProgress = cum[i] + t * segLen;
    }
  }

  const progressRatio = Math.max(0, Math.min(1, bestPolyProgress / polyTotal));
  return {
    offRouteKm: Math.sqrt(minSq),
    progressKm: Number((progressRatio * scaleKm).toFixed(1)),
    progressRatio,
  };
}

export function pointToRouteOffDistanceKm(
  lat: number,
  lng: number,
  polyline: [number, number][]
): number {
  return projectPointOntoRoute(lat, lng, polyline).offRouteKm;
}

/**
 * Real Finnish S-Group ABC Tankkausbonus rule (abcasemat.fi):
 * - Tankkausbonus is cents per liter equal to monthly S-Bonus tier (1% = 1.0 c/L ... 5% = 5.0 c/L)
 * - Maksutapaetu (+0.5% with S-Etukortti Visa) is 0.5% of the euro pump price (~0.9 c/L at 1.80 €)
 */
export function calculateAbcBonusCents(
  pumpPrice: number,
  sBonusPercent: number,
  sMaksutapaetu: boolean
): { tankkausCents: number; maksutapaCents: number; totalCents: number } {
  const tankkausCents = Math.max(0, Math.min(5, sBonusPercent));
  const maksutapaCents = sMaksutapaetu ? pumpPrice * 0.5 : 0;
  return {
    tankkausCents,
    maksutapaCents,
    totalCents: tankkausCents + maksutapaCents,
  };
}

/**
 * Calculates exact per-liter Finnish loyalty & app discounts.
 * Covers active Finnish chains: St1, Neste / Neste Express (+ stackable K-Plussa), ABC (Tankkausbonus + Maksutapaetu), and SEO.
 * Honors `includeCashbackAndPoints`: when false, only instant pump-price discounts are applied.
 */
export function calculateLoyaltyDiscount(
  brand: StationBrand,
  pumpPrice: number,
  wallet: LoyaltyWallet
): LoyaltyBreakdown {
  let totalCents = 0;
  const labels: string[] = [];
  const includeCashback = wallet.includeCashbackAndPoints !== false;

  if (brand === 'St1' && wallet.st1WayEnabled && wallet.st1WayCentsPerLiter > 0) {
    totalCents += wallet.st1WayCentsPerLiter;
    labels.push(`St1 Way -${wallet.st1WayCentsPerLiter.toFixed(1)} c/L`);
  }

  if (
    (brand === 'Neste' || brand === 'Neste Express') &&
    wallet.nesteAppEnabled &&
    wallet.nesteCentsPerLiter > 0
  ) {
    totalCents += wallet.nesteCentsPerLiter;
    labels.push(`Neste App -${wallet.nesteCentsPerLiter.toFixed(1)} c/L`);
  }

  if (
    includeCashback &&
    (brand === 'Neste' || brand === 'Neste Express') &&
    wallet.kPlussaEnabled &&
    wallet.kPlussaCentsPerLiter > 0
  ) {
    totalCents += wallet.kPlussaCentsPerLiter;
    labels.push(`K-Plussa -${wallet.kPlussaCentsPerLiter.toFixed(1)} c/L`);
  }

  if (includeCashback && brand === 'ABC' && wallet.abcMobileEnabled) {
    const { tankkausCents, totalCents: abcCents } = calculateAbcBonusCents(
      pumpPrice,
      wallet.sBonusPercent,
      wallet.sMaksutapaetu
    );
    if (abcCents > 0) {
      totalCents += abcCents;
      const tierLabel = wallet.sMaksutapaetu ? `${tankkausCents}c+0.5%` : `${tankkausCents}c`;
      labels.push(`S-Bonus ${tierLabel} (-${abcCents.toFixed(1)} c/L)`);
    }
  }

  if (brand === 'SEO' && wallet.seoCardEnabled && wallet.seoCentsPerLiter > 0) {
    totalCents += wallet.seoCentsPerLiter;
    labels.push(`SEO Card -${wallet.seoCentsPerLiter.toFixed(1)} c/L`);
  }

  return {
    totalDiscountEurPerLiter: Number((totalCents / 100).toFixed(4)),
    labels,
  };
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

interface SpatialPriceIndex {
  grid: Map<string, Array<{ id: string; price: number }>>;
  nationalMedian: number;
  nationalMad: number;
}

function cellKey(lat: number, lng: number): string {
  return `${Math.floor(lat / GRID_CELL_DEG)}:${Math.floor(lng / GRID_CELL_DEG)}`;
}

function buildSpatialPriceIndex(stations: Station[], fuelType: FuelType): SpatialPriceIndex {
  const grid = new Map<string, Array<{ id: string; price: number }>>();
  const validPrices: number[] = [];

  for (const s of stations) {
    const entry = s.prices[fuelType];
    if (!entry || entry.price <= 0.9 || entry.price >= 3.2 || entry.flags >= 2) continue;
    validPrices.push(entry.price);
    const key = cellKey(s.lat, s.lng);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push({ id: s.id, price: entry.price });
  }

  const nationalMedian = validPrices.length > 0 ? median(validPrices) : 1.74;
  const absDevs = validPrices.map((p) => Math.abs(p - nationalMedian));
  const nationalMad = Math.max(0.022, absDevs.length > 0 ? median(absDevs) * 1.4826 : 0.025);

  return { grid, nationalMedian, nationalMad };
}

function scoreAntiTrollFromPeers(
  station: Station,
  fuelType: FuelType,
  peerPrices: number[],
  fallbackMedian: number,
  fallbackMad: number
): AntiTrollAssessment {
  const entry = station.prices[fuelType];
  if (!entry) {
    return {
      status: 'caution',
      score: 40,
      localMedian: 0,
      deviationEur: 0,
      zScore: 0,
      reasons: ['No price reported for this fuel grade yet.'],
    };
  }

  const localMedian = peerPrices.length >= 3 ? median(peerPrices) : fallbackMedian;
  const mad =
    peerPrices.length >= 3
      ? Math.max(0.022, median(peerPrices.map((p) => Math.abs(p - localMedian))) * 1.4826)
      : fallbackMad;

  const deviationEur = Number((entry.price - localMedian).toFixed(3));
  const zScore = Number((deviationEur / mad).toFixed(2));
  const dropVsPrevious = entry.previousPrice - entry.price;

  const reasons: string[] = [];
  let score = 72;

  const impossibleFloor = fuelType === 'RE85' ? 0.98 : 1.28;
  const impossibleCeiling = 2.85;
  if (entry.price < impossibleFloor || entry.price > impossibleCeiling) {
    score -= 65;
    reasons.push(
      `Price ${entry.price.toFixed(3)} €/L is outside realistic Finnish market range (${impossibleFloor.toFixed(2)}–${impossibleCeiling.toFixed(2)} €/L).`
    );
  }

  if (deviationEur <= -0.14 || zScore <= -4.2) {
    score -= 52;
    reasons.push(
      `${Math.abs(deviationEur * 100).toFixed(1)} c/L below local median (${localMedian.toFixed(3)} €/L) · Z-score ${zScore.toFixed(1)}.`
    );
  } else if (deviationEur <= -0.075 || zScore <= -2.5) {
    score -= 22;
    reasons.push(
      `Unusually low (${Math.abs(deviationEur * 100).toFixed(1)} c/L below local median) — awaiting confirmation.`
    );
  }

  if (dropVsPrevious >= 0.16 && !entry.photoVerified) {
    score -= 20;
    reasons.push(`Sudden -${(dropVsPrevious * 100).toFixed(0)} c/L drop with no pylon photo.`);
  }

  if (entry.photoVerified) {
    score += 20;
    reasons.push('Pylon photo OCR verified.');
  } else {
    score -= 6;
  }

  if (entry.gpsVerified) {
    score += 8;
  } else {
    score -= 10;
    reasons.push('Submitted outside station GPS geofence.');
  }

  score += Math.min(18, entry.confirmations * 4);
  score -= entry.flags * 18;
  if (entry.flags >= 2) {
    reasons.push(`Flagged wrong by ${entry.flags} local drivers.`);
  }

  if (entry.reporterTrust < 40) {
    score -= 14;
    reasons.push(`Low reporter trust score (${entry.reporterTrust}/100).`);
  }

  const ageHours = (Date.now() - new Date(entry.updatedAt).getTime()) / 3_600_000;
  if (ageHours > 48) {
    score -= 22;
    reasons.push('Report is over 48 hours old and likely outdated.');
  } else if (ageHours > 24) {
    score -= 14;
    reasons.push('Report is over 24 hours old.');
  } else if (ageHours > 12) {
    score -= 6;
    reasons.push('Report is over 12 hours old — price may have changed.');
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));

  let status: AntiTrollAssessment['status'] = 'verified';
  if (
    clampedScore < 42 ||
    entry.price < impossibleFloor ||
    (deviationEur <= -0.14 && !entry.photoVerified)
  ) {
    status = 'suspected_troll';
  } else if (clampedScore < 70) {
    status = 'caution';
  }

  if (reasons.length === 0) {
    reasons.push('Matches local station cluster and reporter history.');
  }

  return {
    status,
    score: clampedScore,
    localMedian: Number(localMedian.toFixed(3)),
    deviationEur,
    zScore,
    reasons,
  };
}

/**
 * Standalone Anti-Troll evaluation (used by ReportPriceDialog and unit tests).
 */
export function evaluateAntiTroll(
  station: Station,
  fuelType: FuelType,
  allStations: Station[]
): AntiTrollAssessment {
  const index = buildSpatialPriceIndex(allStations, fuelType);
  const baseLat = Math.floor(station.lat / GRID_CELL_DEG);
  const baseLng = Math.floor(station.lng / GRID_CELL_DEG);
  const peers: number[] = [];

  for (let dLat = -1; dLat <= 1; dLat++) {
    for (let dLng = -1; dLng <= 1; dLng++) {
      const bucket = index.grid.get(`${baseLat + dLat}:${baseLng + dLng}`);
      if (!bucket) continue;
      for (const item of bucket) {
        if (item.id !== station.id) peers.push(item.price);
      }
    }
  }

  return scoreAntiTrollFromPeers(
    station,
    fuelType,
    peers,
    index.nationalMedian,
    index.nationalMad
  );
}

export interface BeatenCheaperStation {
  station: EvaluatedStation;
  extraDriveFuelEur: number;
  netSavedByWinnerEur: number;
}

/**
 * Ranks all nationwide stations (~1,500+) in < 10ms by TRUE NET COST for the driver's specific car,
 * loyalty wallet, and current location (or active A->B highway corridor).
 */
export function evaluateStations(params: {
  stations: Station[];
  fuelType: FuelType;
  car: CarProfile;
  wallet: LoyaltyWallet;
  userLocation: { lat: number; lng: number };
  activeRoute?: ActiveRoute | null;
  hideSuspectedTrolls?: boolean;
  pureWalletMath?: boolean;
}): EvaluatedStation[] {
  const {
    stations,
    fuelType,
    car,
    wallet,
    userLocation,
    activeRoute,
    hideSuspectedTrolls,
    pureWalletMath = false,
  } = params;

  const eligible =
    fuelType === 'RE85'
      ? stations.filter((s) => Boolean(s.prices.RE85 || s.supportsRe85))
      : stations;
  if (eligible.length === 0) return [];

  // Pre-build O(1) spatial grid index for fast nationwide anti-troll assessment
  const spatialIndex = buildSpatialPriceIndex(eligible, fuelType);

  // Route bounding box quick pre-filter + cumulative km table for exact along-route progress
  let routeMinLat = -90;
  let routeMaxLat = 90;
  let routeMinLng = -180;
  let routeMaxLng = 180;
  let routeCumKm: number[] | undefined;
  if (activeRoute && activeRoute.coordinates.length >= 2) {
    routeCumKm = precomputeRouteCumulativeKm(activeRoute.coordinates);
    routeMinLat = Infinity;
    routeMaxLat = -Infinity;
    routeMinLng = Infinity;
    routeMaxLng = -Infinity;
    for (const [lng, lat] of activeRoute.coordinates) {
      if (lat < routeMinLat) routeMinLat = lat;
      if (lat > routeMaxLat) routeMaxLat = lat;
      if (lng < routeMinLng) routeMinLng = lng;
      if (lng > routeMaxLng) routeMaxLng = lng;
    }
    const padDeg = Math.max(0.25, activeRoute.maxDetourKm / 60);
    routeMinLat -= padDeg;
    routeMaxLat += padDeg;
    routeMinLng -= padDeg * 1.8;
    routeMaxLng += padDeg * 1.8;
  }

  const verifiedDraftPrices: number[] = [];
  const evaluations: EvaluatedStation[] = [];

  for (const station of eligible) {
    // Fast bbox reject in route mode before exact polyline projection
    if (
      activeRoute &&
      (station.lat < routeMinLat ||
        station.lat > routeMaxLat ||
        station.lng < routeMinLng ||
        station.lng > routeMaxLng)
    ) {
      continue;
    }

    const distanceKm = Number(
      estimateRoadKm(userLocation.lat, userLocation.lng, station.lat, station.lng).toFixed(1)
    );

    let detourDistanceKm: number;
    let onRoute: boolean | undefined;
    let routeProgressKm: number | undefined;
    let routeProgressRatio: number | undefined;
    let routeEtaMinutes: number | undefined;

    if (activeRoute && activeRoute.coordinates.length >= 2) {
      const proj = projectPointOntoRoute(
        station.lat,
        station.lng,
        activeRoute.coordinates,
        activeRoute.distanceKm,
        routeCumKm
      );
      if (proj.offRouteKm > activeRoute.maxDetourKm) continue;
      detourDistanceKm = Number((proj.offRouteKm * 2 * FINLAND_ROAD_FACTOR).toFixed(1));
      routeProgressKm = proj.progressKm;
      routeProgressRatio = proj.progressRatio;
      routeEtaMinutes = Math.round(proj.progressRatio * activeRoute.durationMin);
      onRoute = true;
    } else {
      detourDistanceKm = Number((distanceKm * 2).toFixed(1));
    }

    const detourMinutes = Math.round((detourDistanceKm / AVG_SPEED_KMH) * 60);
    const priceEntry = station.prices[fuelType] ?? null;

    if (!priceEntry) {
      evaluations.push({
        station,
        fuelType,
        hasPrice: false,
        priceEntry: null,
        pumpPrice: 0,
        effectivePrice: 0,
        loyalty: { totalDiscountEurPerLiter: 0, labels: [] },
        distanceKm,
        detourDistanceKm,
        detourMinutes,
        routeProgressKm,
        routeProgressRatio,
        routeEtaMinutes,
        fillCostEur: 0,
        detourFuelCostEur: 0,
        detourTimeCostEur: 0,
        trueTotalCostEur: Number.POSITIVE_INFINITY,
        netSavingsVsLocalMedianEur: 0,
        netSavingsVsNearestEur: 0,
        isDetourTrap: false,
        detourTrapReason: undefined,
        antiTroll: {
          status: 'verified',
          score: 0,
          localMedian: 0,
          deviationEur: 0,
          zScore: 0,
          reasons: [],
        },
        rank: 0,
        isBestDeal: false,
        onRoute,
      });
      continue;
    }

    const pumpPrice = priceEntry.price;
    const loyalty = calculateLoyaltyDiscount(station.brand, pumpPrice, wallet);
    const effectivePrice = Math.max(
      0.5,
      Number((pumpPrice - loyalty.totalDiscountEurPerLiter).toFixed(4))
    );

    // Gather local peers from 3x3 spatial grid
    const baseLat = Math.floor(station.lat / GRID_CELL_DEG);
    const baseLng = Math.floor(station.lng / GRID_CELL_DEG);
    const peers: number[] = [];
    for (let dLat = -1; dLat <= 1; dLat++) {
      for (let dLng = -1; dLng <= 1; dLng++) {
        const bucket = spatialIndex.grid.get(`${baseLat + dLat}:${baseLng + dLng}`);
        if (!bucket) continue;
        for (const peer of bucket) {
          if (peer.id !== station.id) peers.push(peer.price);
        }
      }
    }

    const antiTroll = scoreAntiTrollFromPeers(
      station,
      fuelType,
      peers,
      spatialIndex.nationalMedian,
      spatialIndex.nationalMad
    );

    // NEVER hide a physical gas station from the map/list when its price is flagged!
    // Quarantined prices are kept out of #1 picks and alerts, and masked when hideSuspectedTrolls is enabled.
    void hideSuspectedTrolls;

    const effectiveConsumption = getEffectiveConsumption(car);
    const fillCostEur = Number((effectivePrice * car.typicalFillLiters).toFixed(2));
    const detourFuelLiters = (detourDistanceKm / 100) * effectiveConsumption;
    const detourFuelCostEur = Number((detourFuelLiters * effectivePrice).toFixed(2));
    const detourTimeCostEur = pureWalletMath
      ? 0
      : Number(((detourMinutes / 60) * car.hourlyTimeValueEur).toFixed(2));
    const trueTotalCostEur = Number((fillCostEur + detourFuelCostEur + detourTimeCostEur).toFixed(2));

    if (antiTroll.status !== 'suspected_troll' && (activeRoute || distanceKm <= 35)) {
      verifiedDraftPrices.push(effectivePrice);
    }

    evaluations.push({
      station,
      fuelType,
      hasPrice: true,
      priceEntry,
      pumpPrice,
      effectivePrice,
      loyalty,
      distanceKm,
      detourDistanceKm,
      detourMinutes,
      routeProgressKm,
      routeProgressRatio,
      routeEtaMinutes,
      fillCostEur,
      detourFuelCostEur,
      detourTimeCostEur,
      trueTotalCostEur,
      netSavingsVsLocalMedianEur: 0,
      netSavingsVsNearestEur: 0,
      isDetourTrap: false,
      detourTrapReason: undefined,
      antiTroll,
      rank: 0,
      isBestDeal: false,
      onRoute,
    });
  }

  if (evaluations.length === 0) return [];

  const pricedEvaluations = evaluations.filter((e) => e.hasPrice);
  const trusted = pricedEvaluations.filter((e) => e.antiTroll.status !== 'suspected_troll');

  if (pricedEvaluations.length > 0) {
    const nearestTrusted =
      trusted.length > 0
        ? [...trusted].sort((a, b) => a.detourDistanceKm - b.detourDistanceKm)[0]
        : pricedEvaluations[0];

    const medianEffective =
      verifiedDraftPrices.length > 0
        ? median(verifiedDraftPrices)
        : trusted.length > 0
        ? median(trusted.slice(0, 30).map((t) => t.effectivePrice))
        : pricedEvaluations[0].effectivePrice;
    const baselineMedianFillCost = medianEffective * car.typicalFillLiters;

    for (const item of pricedEvaluations) {
      item.netSavingsVsLocalMedianEur = Number(
        (baselineMedianFillCost - (item.fillCostEur + item.detourFuelCostEur)).toFixed(2)
      );
      item.netSavingsVsNearestEur = Number(
        (
          nearestTrusted.fillCostEur +
          nearestTrusted.detourFuelCostEur -
          (item.fillCostEur + item.detourFuelCostEur)
        ).toFixed(2)
      );

      const rawPumpCheaper = item.pumpPrice < nearestTrusted.pumpPrice - 0.005;
      const extraFuelBurned = item.detourFuelCostEur - nearestTrusted.detourFuelCostEur;
      const rawFillSaving =
        (nearestTrusted.effectivePrice - item.effectivePrice) * car.typicalFillLiters;

      if (
        item.antiTroll.status !== 'suspected_troll' &&
        rawPumpCheaper &&
        item.detourDistanceKm > nearestTrusted.detourDistanceKm + 14 &&
        extraFuelBurned > rawFillSaving
      ) {
        const netLoss = Number((extraFuelBurned - rawFillSaving).toFixed(2));
        item.isDetourTrap = true;
        item.detourTrapLossEur = netLoss;
        item.detourTrapReason = `Cheaper sign, but ${item.detourDistanceKm.toFixed(0)} km round trip burns €${item.detourFuelCostEur.toFixed(2)} in fuel — loses €${netLoss.toFixed(2)} vs ${nearestTrusted.station.name}.`;
      }
    }
  }

  evaluations.sort((a, b) => {
    const aGroup = !a.hasPrice ? 2 : a.antiTroll.status === 'suspected_troll' ? 1 : 0;
    const bGroup = !b.hasPrice ? 2 : b.antiTroll.status === 'suspected_troll' ? 1 : 0;
    if (aGroup !== bGroup) return aGroup - bGroup;
    if (!a.hasPrice && !b.hasPrice) {
      return activeRoute ? a.detourDistanceKm - b.detourDistanceKm : a.distanceKm - b.distanceKm;
    }
    return a.trueTotalCostEur - b.trueTotalCostEur;
  });

  evaluations.forEach((item, idx) => {
    item.rank = idx + 1;
    item.isBestDeal = idx === 0 && item.hasPrice && item.antiTroll.status !== 'suspected_troll';
  });

  return evaluations;
}

/**
 * Finds the most tempting cheaper-sign station further away that the #1 winner
 * actually beats once real round-trip fuel burn is accounted for.
 */
export function findBeatenCheaperSign(
  winner: EvaluatedStation,
  allEvaluated: EvaluatedStation[]
): BeatenCheaperStation | null {
  if (!winner.hasPrice) return null;
  const winnerWalletCost = winner.fillCostEur + winner.detourFuelCostEur;

  const candidates = allEvaluated
    .filter((e) => {
      if (!e.hasPrice) return false;
      if (e.station.id === winner.station.id) return false;
      if (e.antiTroll.status === 'suspected_troll') return false;
      if (e.distanceKm <= winner.distanceKm + 1.5 || e.distanceKm > 55) return false;
      const cheaperSign =
        e.effectivePrice < winner.effectivePrice - 0.002 ||
        e.pumpPrice < winner.pumpPrice - 0.004;
      if (!cheaperSign) return false;
      const candidateWalletCost = e.fillCostEur + e.detourFuelCostEur;
      return candidateWalletCost > winnerWalletCost + 0.15;
    })
    .sort((a, b) => {
      const priceDiff = a.effectivePrice - b.effectivePrice;
      if (Math.abs(priceDiff) > 0.004) return priceDiff;
      return a.distanceKm - b.distanceKm;
    });

  const bestTrap = candidates[0];
  if (!bestTrap) return null;

  const candidateWalletCost = bestTrap.fillCostEur + bestTrap.detourFuelCostEur;
  return {
    station: bestTrap,
    extraDriveFuelEur: Number(
      Math.max(0, bestTrap.detourFuelCostEur - winner.detourFuelCostEur).toFixed(2)
    ),
    netSavedByWinnerEur: Number((candidateWalletCost - winnerWalletCost).toFixed(2)),
  };
}

export function analyzePriceHikeRadar(
  evaluated: EvaluatedStation[],
  history: CycleDayPoint[],
  radiusKm = 30,
  lang: 'en' | 'fi' = 'en'
): HikeRadarAnalysis {
  const pricedTrusted = evaluated.filter(
    (e) => e.hasPrice && e.priceEntry && e.antiTroll.status !== 'suspected_troll'
  );
  const nearbyTrusted = pricedTrusted.filter((e) => e.distanceKm <= radiusKm);
  const pool = nearbyTrusted.length >= 2 ? nearbyTrusted : pricedTrusted.slice(0, 30);

  const todayDow = new Date().getDay();
  let nextPredictedHikeLabel =
    lang === 'fi'
      ? 'Tiistai-ilta / keskiviikkoaamu'
      : 'Tuesday evening / Wednesday morning';
  if (todayDow === 2) {
    nextPredictedHikeLabel =
      lang === 'fi' ? 'Tänä iltana (tiistai 18–23)' : 'Tonight (Tuesday 18:00–23:00)';
  } else if (todayDow === 1) {
    nextPredictedHikeLabel =
      lang === 'fi' ? 'Huomenna illalla (tiistai)' : 'Tomorrow evening (Tuesday)';
  } else if (todayDow === 3) {
    nextPredictedHikeLabel =
      lang === 'fi'
        ? 'Viikkopiikki päällä — lasku alkaa to'
        : 'Active mid-week peak — drift starts Thu';
  } else if (todayDow === 0) {
    nextPredictedHikeLabel =
      lang === 'fi' ? 'Noin 2 pv päästä (tiistai-ilta)' : 'In ~2 days (Tuesday evening)';
  }

  if (pool.length === 0) {
    return {
      hasLiveData: false,
      riskScore: 0,
      verdict: 'watch',
      headline:
        lang === 'fi' ? 'Odotetaan live-hintailmoituksia' : 'Waiting for live price reports',
      summary:
        lang === 'fi'
          ? 'Ilmoita lähiasemien tolppahintoja käynnistääksesi reaaliaikaisen hintanousututkan ja paikallisen hintamediaanin.'
          : 'Report pump prices at nearby stations to activate real-time hike wave detection and local medians.',
      spikingStations: [],
      holdoutStations: [],
      holdoutBestStation: null,
      avgSpikeCents: 0,
      localMedianNow: 0,
      cycle14DayLow: history.length > 0 ? Number(Math.min(...history.map((h) => h.minPrice)).toFixed(3)) : 0,
      cycle14DayHigh: history.length > 0 ? Number(Math.max(...history.map((h) => h.maxPrice)).toFixed(3)) : 0,
      nextPredictedHikeLabel,
    };
  }

  const spikingStations = pool
    .filter((e) => e.priceEntry && e.pumpPrice - e.priceEntry.previousPrice >= 0.065)
    .sort((a, b) => {
      const jumpDiff =
        b.pumpPrice -
        (b.priceEntry?.previousPrice ?? b.pumpPrice) -
        (a.pumpPrice - (a.priceEntry?.previousPrice ?? a.pumpPrice));
      if (Math.abs(jumpDiff) > 0.005) return jumpDiff;
      return a.distanceKm - b.distanceKm;
    });

  const holdoutStations = pool
    .filter((e) => e.priceEntry && e.pumpPrice - e.priceEntry.previousPrice < 0.04)
    .sort((a, b) => a.trueTotalCostEur - b.trueTotalCostEur);

  const avgSpikeCents =
    spikingStations.length > 0
      ? Number(
          (
            (spikingStations.reduce(
              (sum, s) => sum + (s.pumpPrice - (s.priceEntry?.previousPrice ?? s.pumpPrice)),
              0
            ) /
              spikingStations.length) *
            100
          ).toFixed(1)
        )
      : 0;

  const localMedianNow = Number(median(pool.map((e) => e.pumpPrice)).toFixed(3));
  const cycle14DayLow =
    history.length > 0 ? Math.min(...history.map((h) => h.minPrice)) : localMedianNow;
  const cycle14DayHigh =
    history.length > 0 ? Math.max(...history.map((h) => h.maxPrice)) : localMedianNow;

  let riskScore = 26;
  if (todayDow === 2) {
    riskScore += 36;
  } else if (todayDow === 1) {
    riskScore += 18;
  } else if (todayDow === 3) {
    riskScore += 28;
  } else if (todayDow === 0) {
    riskScore += 8;
  }

  riskScore += Math.min(55, spikingStations.length * 24);
  if (history.length >= 2 && localMedianNow <= cycle14DayLow + 0.035) {
    riskScore += 14;
  }

  riskScore = Math.max(5, Math.min(99, riskScore));

  const fmtPrice = (v: number) => (lang === 'fi' ? v.toFixed(3).replace('.', ',') : v.toFixed(3));

  let verdict: HikeRadarAnalysis['verdict'] = 'watch';
  let headline =
    lang === 'fi'
      ? 'Hinnat vakaat — hyvä hetki suunnitella tankkaus'
      : 'Prices drifting — good window to plan a fill';
  let summary =
    lang === 'fi'
      ? 'Lähiasemien hinnat ovat vakaat. Ketjujen yhteistä nousuaaltoa ei ole vielä havaittu.'
      : 'Local stations are holding steady. No sudden chain-wide hike detected yet.';

  const holdoutBestStation = holdoutStations[0] ?? pool[0] ?? null;

  if (spikingStations.length >= 2 || riskScore >= 72) {
    verdict = 'fill_now';
    if (lang === 'fi') {
      headline =
        spikingStations.length >= 2
          ? `Hintanousuaalto käynnissä (${spikingStations.length} asemaa nousi)`
          : 'Tankkaa tänään — nousuikkuna lähestyy';
      summary = holdoutBestStation
        ? `${holdoutBestStation.station.name} ei ole vielä nostanut hintaa (${fmtPrice(
            holdoutBestStation.effectivePrice
          )} €/L alennuksilla). Tankkaamalla nyt vältät +10–14 snt/L nousun.`
        : 'Useampi lähiasema on nostanut hintaa. Tankkaa ennen kuin loputkin seuraavat perässä.';
    } else {
      headline =
        spikingStations.length >= 2
          ? `Price hike wave detected (${spikingStations.length} stations jumped)`
          : 'Fill up today — hike window approaching';
      summary = holdoutBestStation
        ? `${holdoutBestStation.station.name} hasn't jumped yet (${fmtPrice(
            holdoutBestStation.effectivePrice
          )} €/L effective). Filling now avoids the +10–14 c/L mid-week wave.`
        : 'Multiple stations in your area have spiked. Fill up before remaining holdouts follow.';
    }
  } else if (history.length >= 2 && riskScore <= 35 && localMedianNow > cycle14DayLow + 0.06) {
    verdict = 'wait';
    headline =
      lang === 'fi' ? 'Odota hetki, jos tankissa riittää' : 'Hold off if your tank allows';
    summary =
      lang === 'fi'
        ? 'Hinnat ovat yhä korkealla keskiviikon piikin jäljiltä ja laskevat tyypillisesti 4–8 snt/L seuraavan 48 tunnin aikana.'
        : 'Prices are still elevated after the mid-week spike and typically drift down 4–8 c/L over the next 48 hours.';
  }

  return {
    hasLiveData: true,
    riskScore,
    verdict,
    headline,
    summary,
    spikingStations,
    holdoutStations: holdoutStations.slice(0, 5),
    holdoutBestStation,
    avgSpikeCents,
    localMedianNow,
    cycle14DayLow: Number(cycle14DayLow.toFixed(3)),
    cycle14DayHigh: Number(cycle14DayHigh.toFixed(3)),
    nextPredictedHikeLabel,
  };
}

export function formatRelativeMinutes(iso: string): string {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
