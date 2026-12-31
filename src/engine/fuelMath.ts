import {
  isCngOnlyStation,
  type ActiveRoute,
  type AntiTrollAssessment,
  type CarProfile,
  type CycleDayPoint,
  type EvChargeType,
  type EvaluatedStation,
  type FuelType,
  type HikeRadarAnalysis,
  type LoyaltyBreakdown,
  type LoyaltyWallet,
  type PriceEntry,
  type Station,
  type StationBrand,
} from '../types/fuel';
import { formatDecimal, formatEur, type Language } from '../i18n/translations';
import { finnishWeekday } from './finnishTime';

const EARTH_RADIUS_KM = 6371;
const FINLAND_ROAD_FACTOR = 1.22;
const AVG_SPEED_KMH = 54;
const GRID_CELL_DEG = 0.35; // ~38 km spatial bucket for O(1) nationwide peer lookup
export const WINTER_CONSUMPTION_MULTIPLIER = 1.12;

/** The server refuses prices outside these limits and gives the driver a warning for them. */
export const LOWEST_PRICE: Record<FuelType, number> = {
  '95E10': 1.5,
  '98E5': 1.5,
  diesel: 1.5,
  RE85: 1.05,
  HVO: 1.5,
  CNG: 0.8,
  LPO: 0.8,
  EV: 0.05,
};
export const HIGHEST_PRICE = 3.49;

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

export function matchesEvPromoOperator(
  promoOperator: string | undefined,
  brand: StationBrand,
  evOperator?: string,
  stationName?: string
): boolean {
  const target = (promoOperator ?? '').trim().toLowerCase();
  if (!target) return false;
  if (target === 'all') return true;
  const hay = `${evOperator ?? ''} ${stationName ?? ''} ${brand !== 'Other' ? brand : ''}`.toLowerCase();
  if (!hay.trim()) return false;
  const needle = target.replace(/\s+(?:lataus|supercharger)$/, '').replace(/^abc-lataus$/, 'abc');
  return hay.includes(needle) || (needle === 'k-lataus' && hay.includes('k auto'));
}

/**
 * Calculates realistic EV charging duration plus any session start fee or per-minute time fee
 * published in Fintraffic Digitraffic AFIR tariffs.
 */
export function calculateEvSessionFees(
  station: Station,
  chargeKwh: number,
  mode: EvChargeType = 'DC'
) {
  const ac = mode === 'AC';
  const powerKw = ac ? station.evAcMaxKw : station.evMaxKw;
  const startFeeEur = (ac ? station.evAcStartFeeEur : station.evDcStartFeeEur) ?? 0;
  const timeFeeEurMin = (ac ? station.evAcTimeFeeEurMin : station.evDcTimeFeeEurMin) ?? 0;
  const timeFreeMin = (ac ? station.evAcTimeFreeMin : station.evDcTimeFreeMin) ?? 0;
  let chargeMinutes: number | undefined;
  if (chargeKwh > 0 && (powerKw || timeFeeEurMin > 0)) {
    const kw = powerKw && powerKw > 0 ? powerKw : ac ? 11 : 100;
    const avgKw = ac ? Math.min(kw, 11) : Math.min(kw * 0.72, 130);
    chargeMinutes = Math.max(1, Math.round((chargeKwh / Math.max(3, avgKw)) * 60));
  }
  const billable = timeFeeEurMin > 0 && chargeMinutes ? Math.max(0, chargeMinutes - timeFreeMin) : 0;
  const timeFeeCostEur = Number((billable * timeFeeEurMin).toFixed(2));
  const extraFeesEur = Number((startFeeEur + timeFeeCostEur).toFixed(2));
  return { powerKw, chargeMinutes, startFeeEur, timeFeeEurMin, timeFreeMin, timeFeeCostEur, extraFeesEur };
}

/**
 * Calculates exact per-liter Finnish loyalty & app discounts (plus EV S-Bonus and EV promo/campaign codes).
 * Covers active Finnish chains: St1, Neste / Neste Express (+ stackable K-Plussa), ABC (Tankkausbonus + Maksutapaetu), and SEO.
 * Honors `includeCashbackAndPoints`: when false, only instant pump-price discounts are applied.
 */
export function calculateLoyaltyDiscount(
  brand: StationBrand,
  pumpPrice: number,
  wallet: LoyaltyWallet,
  fuelType?: FuelType,
  lang: Language = 'en',
  evOperator?: string,
  stationName?: string
): LoyaltyBreakdown {
  let totalCents = 0;
  const labels: string[] = [];
  const includeCashback = wallet.includeCashbackAndPoints !== false;
  const fi = lang === 'fi';
  const fmt = (n: number) => (fi ? n.toFixed(1).replace('.', ',') : n.toFixed(1));
  const unitL = fi ? 'snt/L' : 'c/L';
  const unitKwh = fi ? 'snt/kWh' : 'c/kWh';

  if (fuelType === 'EV') {
    if (
      includeCashback &&
      (brand === 'ABC' || (evOperator ?? '').toLowerCase().includes('abc')) &&
      wallet.abcMobileEnabled
    ) {
      const bonusPct = Math.max(0, Math.min(5, wallet.sBonusPercent)) + (wallet.sMaksutapaetu ? 0.5 : 0);
      const abcCents = pumpPrice * bonusPct;
      if (abcCents > 0) {
        totalCents += abcCents;
        labels.push(`S-Bonus ${fmt(bonusPct)}${fi ? ' %' : '%'} (-${fmt(abcCents)} ${unitKwh})`);
      }
    }

    const promoPct = Math.max(0, Math.min(50, wallet.evPromoDiscountPercent ?? 0));
    if (
      wallet.evPromoEnabled &&
      promoPct > 0 &&
      matchesEvPromoOperator(wallet.evPromoOperator, brand, evOperator, stationName)
    ) {
      const promoCents = pumpPrice * promoPct;
      if (promoCents > 0) {
        totalCents += promoCents;
        const rawLabel = (wallet.evPromoLabel ?? '').trim();
        const opName =
          wallet.evPromoOperator && wallet.evPromoOperator !== 'ALL'
            ? wallet.evPromoOperator
            : fi
            ? 'Kampanja'
            : 'Promo';
        const tag = rawLabel || opName;
        labels.push(`${tag} -${Math.round(promoPct)}${fi ? ' %' : '%'} (-${fmt(promoCents)} ${unitKwh})`);
      }
    }

    return {
      totalDiscountEurPerLiter: Number((totalCents / 100).toFixed(4)),
      labels,
    };
  }

  if (brand === 'St1' && wallet.st1WayEnabled && wallet.st1WayCentsPerLiter > 0) {
    totalCents += wallet.st1WayCentsPerLiter;
    labels.push(`St1 Way -${fmt(wallet.st1WayCentsPerLiter)} ${unitL}`);
  }

  if (
    (brand === 'Neste' || brand === 'Neste Express') &&
    wallet.nesteAppEnabled &&
    wallet.nesteCentsPerLiter > 0
  ) {
    totalCents += wallet.nesteCentsPerLiter;
    labels.push(`${fi ? 'Neste-sovellus' : 'Neste App'} -${fmt(wallet.nesteCentsPerLiter)} ${unitL}`);
  }

  if (
    includeCashback &&
    (brand === 'Neste' || brand === 'Neste Express') &&
    wallet.kPlussaEnabled &&
    wallet.kPlussaCentsPerLiter > 0
  ) {
    totalCents += wallet.kPlussaCentsPerLiter;
    labels.push(`K-Plussa -${fmt(wallet.kPlussaCentsPerLiter)} ${unitL}`);
  }

  if (includeCashback && brand === 'ABC' && wallet.abcMobileEnabled) {
    const { tankkausCents, totalCents: abcCents } = calculateAbcBonusCents(
      pumpPrice,
      wallet.sBonusPercent,
      wallet.sMaksutapaetu
    );
    if (abcCents > 0) {
      totalCents += abcCents;
      const cWord = fi ? ' snt' : 'c';
      const tierLabel = wallet.sMaksutapaetu
        ? `${tankkausCents}${cWord}+${fi ? '0,5 %' : '0.5%'}`
        : `${tankkausCents}${cWord}`;
      labels.push(`S-Bonus ${tierLabel} (-${fmt(abcCents)} ${unitL})`);
    }
  }

  if (brand === 'SEO' && wallet.seoCardEnabled && wallet.seoCentsPerLiter > 0) {
    totalCents += wallet.seoCentsPerLiter;
    labels.push(`${fi ? 'SEO-kortti' : 'SEO Card'} -${fmt(wallet.seoCentsPerLiter)} ${unitL}`);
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

/** Median distance from the median, scaled to be comparable with a standard deviation. */
const spread = (prices: number[], middle: number) =>
  median(prices.map((p) => Math.abs(p - middle))) * 1.4826;

/** The median of the other prices, or null when there are none. */
function medianWithout(sorted: number[], price: number): number | null {
  const own = sorted.indexOf(price);
  const count = own < 0 ? sorted.length : sorted.length - 1;
  if (count === 0) return null;
  const other = (i: number) => sorted[own < 0 || i < own ? i : i + 1];
  const mid = Math.floor(count / 2);
  return count % 2 === 0 ? (other(mid - 1) + other(mid)) / 2 : other(mid);
}

interface SpatialPriceIndex {
  grid: Map<string, Array<{ id: string; price: number; fresh: boolean }>>;
  /** Every believable price in the country (fresh-preferred when enough exist), lowest first */
  nationalPrices: number[];
  nationalMad: number;
}

const FRESH_PEER_MS = 72 * 3_600_000;

function cellKey(lat: number, lng: number): string {
  return `${Math.floor(lat / GRID_CELL_DEG)}:${Math.floor(lng / GRID_CELL_DEG)}`;
}

function buildSpatialPriceIndex(stations: Station[], fuelType: FuelType): SpatialPriceIndex {
  const grid = new Map<string, Array<{ id: string; price: number; fresh: boolean }>>();
  const validPrices: number[] = [];
  const freshPrices: number[] = [];
  const nowMs = Date.now();

  for (const s of stations) {
    const entry = s.prices[fuelType];
    if (!entry || entry.price < LOWEST_PRICE[fuelType] || entry.price > HIGHEST_PRICE || entry.flags >= 2) continue;
    const ts = Date.parse(entry.checkedAt ?? entry.updatedAt);
    const fresh =
      Boolean(s.isEvFeed && entry.source === 'station_feed') ||
      (Number.isFinite(ts) && nowMs - ts <= FRESH_PEER_MS);
    validPrices.push(entry.price);
    if (fresh) freshPrices.push(entry.price);
    const key = cellKey(s.lat, s.lng);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push({ id: s.id, price: entry.price, fresh });
  }

  const natPool = freshPrices.length >= 5 ? freshPrices : validPrices;
  return {
    grid,
    nationalPrices: natPool.sort((a, b) => a - b),
    nationalMad: Math.max(0.025, spread(natPool, median(natPool))),
  };
}

function collectLocalPeers(index: SpatialPriceIndex, station: Station): number[] {
  const baseLat = Math.floor(station.lat / GRID_CELL_DEG);
  const baseLng = Math.floor(station.lng / GRID_CELL_DEG);
  const freshPeers: number[] = [];
  const allPeers: number[] = [];

  for (let dLat = -1; dLat <= 1; dLat++) {
    for (let dLng = -1; dLng <= 1; dLng++) {
      const bucket = index.grid.get(`${baseLat + dLat}:${baseLng + dLng}`);
      if (!bucket) continue;
      for (const peer of bucket) {
        if (peer.id === station.id) continue;
        allPeers.push(peer.price);
        if (peer.fresh) freshPeers.push(peer.price);
      }
    }
  }
  return freshPeers.length >= 3 ? freshPeers : allPeers;
}

function scoreAntiTrollFromPeers(
  station: Station,
  fuelType: FuelType,
  peerPrices: number[],
  { nationalPrices, nationalMad }: SpatialPriceIndex,
  lang: Language
): AntiTrollAssessment {
  const fi = lang === 'fi';
  const entry = station.prices[fuelType];
  if (!entry) {
    return {
      status: 'caution',
      score: 40,
      localMedian: 0,
      medianOf: null,
      deviationEur: 0,
      zScore: 0,
      reasons: [],
    };
  }

  const hasLocal = peerPrices.length >= 3;
  const comparedWith = hasLocal ? median(peerPrices) : medianWithout(nationalPrices, entry.price);
  const mad = hasLocal ? Math.max(0.025, spread(peerPrices, comparedWith!)) : nationalMad;
  const medianOf = hasLocal ? 'local' : comparedWith === null ? null : 'national';

  const deviationEur = comparedWith === null ? 0 : Number((entry.price - comparedWith).toFixed(3));
  const zScore = Number((deviationEur / mad).toFixed(2));

  // Official live operator tariff feed (Fintraffic Digitraffic AFIR, CC BY 4.0) is always verified
  if (station.isEvFeed && entry.source === 'station_feed') {
    return {
      status: 'verified',
      score: 98,
      localMedian: comparedWith ? Number(comparedWith.toFixed(3)) : 0,
      medianOf,
      deviationEur,
      zScore,
      reasons: [
        fi
          ? 'Virallinen Fintraffic Digitraffic -lataushinta (CC BY 4.0).'
          : 'Official Fintraffic Digitraffic charging tariff (CC BY 4.0).',
      ],
    };
  }

  const dropVsPrevious = entry.previousPrice - entry.price;
  const priceUnit = fuelType === 'EV' ? '€/kWh' : '€/L';
  const centUnit = fuelType === 'EV' ? (fi ? 'snt/kWh' : 'c/kWh') : fi ? 'snt/L' : 'c/L';

  const num = (value: number, decimals: number) => formatDecimal(value, decimals, lang);
  const belowMedian = () => {
    const cents = num(Math.abs(deviationEur * 100), 1);
    const price = num(comparedWith ?? 0, 3);
    if (fi) return `${cents} ${centUnit} alle ${hasLocal ? 'lähialueen' : 'koko maan'} mediaanin (${price} ${priceUnit}).`;
    return `${cents} ${centUnit} below the ${hasLocal ? 'local' : 'national'} median (${price} ${priceUnit}).`;
  };

  const reasons: string[] = [];
  let score = 74;

  const isImpossible = entry.price < LOWEST_PRICE[fuelType] || entry.price > HIGHEST_PRICE;
  if (isImpossible) {
    score -= 65;
    const range = `${num(LOWEST_PRICE[fuelType], 2)}–${num(HIGHEST_PRICE, 2)} ${priceUnit}`;
    reasons.push(
      fi
        ? `Hinta ${num(entry.price, 3)} ${priceUnit} ei ole Suomessa uskottava (${range}).`
        : `${num(entry.price, 3)} ${priceUnit} is not a believable price in Finland (${range}).`
    );
  }

  // Real Finnish stations routinely vary 10–18 c/L across weekly cycles; only extreme drops trigger quarantine.
  if (deviationEur <= -0.22 || (deviationEur <= -0.16 && zScore <= -5.0)) {
    score -= 52;
    reasons.push(belowMedian());
  } else if (deviationEur <= -0.12) {
    score -= 12;
    reasons.push(`${fi ? 'Poikkeuksellisen halpa:' : 'Unusually cheap:'} ${belowMedian()}`);
  }

  if (dropVsPrevious >= 0.22 && !entry.photoVerified) {
    score -= 16;
    const cents = num(dropVsPrevious * 100, 0);
    reasons.push(
      fi
        ? `Hinta putosi kerralla ${cents} ${centUnit} ilman kuvaa hintataulusta.`
        : `Dropped ${cents} ${centUnit} at once without a photo of the sign.`
    );
  }

  if (entry.photoVerified) {
    score += 18;
    reasons.push(fi ? 'Luettu kuvasta hintataulusta.' : 'Read from a photo of the sign.');
  } else {
    score -= 4;
  }

  if (entry.gpsVerified) {
    score += 8;
  } else {
    score -= 6;
    reasons.push(fi ? 'Ei ilmoitettu asemalla (sijaintia ei varmistettu).' : 'Not confirmed to be reported at the station.');
  }

  score += Math.min(18, entry.confirmations * 4);
  score -= entry.flags * 18;
  if (entry.flags >= 2) {
    reasons.push(
      fi ? `${entry.flags} autoilijaa on merkinnyt vääräksi.` : `Marked wrong by ${entry.flags} drivers.`
    );
  }

  const isSuspected =
    score < 40 || isImpossible || (deviationEur <= -0.22 && !entry.photoVerified);

  // An old price may have changed, which makes it uncertain but not fake
  const ageHours = (Date.now() - new Date(entry.checkedAt ?? entry.updatedAt).getTime()) / 3_600_000;
  const outdatedAfter = [48, 24, 12].find((hours) => ageHours > hours);
  if (outdatedAfter) {
    score -= outdatedAfter === 48 ? 22 : outdatedAfter === 24 ? 14 : 6;
    reasons.push(
      fi
        ? `Yli ${outdatedAfter} tuntia vanha ilmoitus — hinta on voinut muuttua.`
        : `Reported over ${outdatedAfter} hours ago — the price may have changed.`
    );
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));

  if (reasons.length === 0) {
    reasons.push(fi ? 'Vastaa muiden asemien hintoja.' : 'In line with the prices of other stations.');
  }

  return {
    status: isSuspected ? 'suspected_troll' : clampedScore < 70 ? 'caution' : 'verified',
    score: clampedScore,
    localMedian: Number((comparedWith ?? 0).toFixed(3)),
    medianOf,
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
  allStations: Station[],
  lang: Language = 'en'
): AntiTrollAssessment {
  const index = buildSpatialPriceIndex(allStations, fuelType);
  return scoreAntiTrollFromPeers(station, fuelType, collectLocalPeers(index, station), index, lang);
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
  pureWalletMath?: boolean;
  lang?: Language;
}): EvaluatedStation[] {
  const {
    stations,
    fuelType,
    car,
    wallet,
    userLocation,
    activeRoute,
    pureWalletMath = false,
    lang = 'en',
  } = params;

  const eligible =
    fuelType === 'EV'
      ? stations.filter((s) => Boolean(s.prices.EV || s.perks.includes('ev_fast')))
      : fuelType === 'CNG'
      ? stations.filter((s) => Boolean(s.prices.CNG || s.supportsCng))
      : fuelType === 'RE85'
      ? stations.filter((s) => !isCngOnlyStation(s) && Boolean(s.prices.RE85 || s.supportsRe85))
      : fuelType === 'HVO'
      ? stations.filter(
          (s) =>
            !isCngOnlyStation(s) &&
            Boolean(
              s.prices.HVO ||
                s.supportsHvo ||
                s.brand === 'Neste' ||
                s.brand === 'Neste Express' ||
                s.brand === 'St1' ||
                s.brand === 'ABC'
            )
        )
      : fuelType === 'LPO'
      ? stations.filter((s) => !isCngOnlyStation(s) && Boolean(s.prices.LPO || s.supportsLpo))
      : stations.filter((s) => !isCngOnlyStation(s));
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
          medianOf: null,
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
    const loyalty = calculateLoyaltyDiscount(
      station.brand,
      pumpPrice,
      wallet,
      fuelType,
      lang,
      station.evOperator,
      station.name
    );
    const effectivePrice = Math.max(
      LOWEST_PRICE[fuelType],
      Number((pumpPrice - loyalty.totalDiscountEurPerLiter).toFixed(4))
    );

    // A suspicious price never hides the station itself: it only keeps the station out of the top picks.
    const antiTroll = scoreAntiTrollFromPeers(
      station,
      fuelType,
      collectLocalPeers(spatialIndex, station),
      spatialIndex,
      lang
    );

    const effectiveConsumption = getEffectiveConsumption(car);
    const evSession =
      fuelType === 'EV'
        ? calculateEvSessionFees(
            station,
            car.typicalFillLiters,
            station.evActiveMode ?? car.evChargeType ?? 'DC'
          )
        : null;
    const fillCostEur = Number(
      (effectivePrice * car.typicalFillLiters + (evSession?.extraFeesEur ?? 0)).toFixed(2)
    );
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
      ...(evSession
        ? {
            evPowerKw: evSession.powerKw,
            evChargeMinutes: evSession.chargeMinutes,
            evStartFeeEur: evSession.startFeeEur || undefined,
            evTimeFeeEurMin: evSession.timeFeeEurMin || undefined,
            evTimeFreeMin: evSession.timeFreeMin || undefined,
            evTimeFeeCostEur: evSession.timeFeeCostEur || undefined,
            evExtraFeesEur: evSession.extraFeesEur || undefined,
          }
        : {}),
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
        const roundTrip = item.detourDistanceKm.toFixed(0);
        const burned = formatEur(item.detourFuelCostEur, lang);
        const other = nearestTrusted.station.name;
        item.detourTrapReason =
          fuelType === 'EV'
            ? lang === 'fi'
              ? `Halvempi lataushinta, mutta ${roundTrip} km:n edestakainen ajo maksaa ${burned} — kalliimpi kuin ${other}, ero ${formatEur(netLoss, lang)}.`
              : `Cheaper charger, but the ${roundTrip} km round trip costs ${burned} in power — loses ${formatEur(netLoss, lang)} vs ${other}.`
            : lang === 'fi'
            ? `Halvempi hintataulu, mutta ${roundTrip} km:n edestakainen ajo vie polttoainetta ${burned} — kalliimpi kuin ${other}, ero ${formatEur(netLoss, lang)}.`
            : `Cheaper sign, but the ${roundTrip} km round trip burns ${burned} in fuel — loses ${formatEur(netLoss, lang)} vs ${other}.`;
      }
    }
  }

  const limitKm = nearbyLimitKm(evaluations);
  evaluations.sort((a, b) => {
    const groupOf = (e: EvaluatedStation) => {
      if (!e.hasPrice) return 3;
      if (e.antiTroll.status === 'suspected_troll') return 2;
      if (!activeRoute && e.distanceKm > limitKm) return 1;
      return 0;
    };
    const aGroup = groupOf(a);
    const bGroup = groupOf(b);
    if (aGroup !== bGroup) return aGroup - bGroup;
    if (!a.hasPrice && !b.hasPrice) {
      return activeRoute ? a.detourDistanceKm - b.detourDistanceKm : a.distanceKm - b.distanceKm;
    }
    return a.trueTotalCostEur - b.trueTotalCostEur;
  });

  const now = Date.now();
  const best = evaluations.find(
    (e) => canBeBest(e, now) && (activeRoute || e.distanceKm <= limitKm)
  );
  evaluations.forEach((item, idx) => {
    item.rank = idx + 1;
    item.isBestDeal = item === best;
  });

  return evaluations;
}

/** An older price is too uncertain to send a driver there. */
export const MAX_BEST_AGE_HOURS = 72;

/** Whether a price is trusted, undisputed and recent enough to be the best choice. */
export function canBeBest(item: EvaluatedStation, now: number): boolean {
  if (
    !item.hasPrice ||
    !item.priceEntry ||
    item.priceEntry.status === 'disputed' ||
    item.antiTroll.status === 'suspected_troll'
  ) {
    return false;
  }
  const ts = item.priceEntry.checkedAt ?? item.priceEntry.updatedAt;
  return now - Date.parse(ts) <= MAX_BEST_AGE_HOURS * 3_600_000;
}

/** How far a station can be and still be worth suggesting: further where all stations are far. */
export function nearbyLimitKm(evaluated: EvaluatedStation[]): number {
  const nearest = evaluated.reduce((least, e) => Math.min(least, e.distanceKm), Infinity);
  return Number.isFinite(nearest) ? Math.max(30, nearest * 1.5) : 30;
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

/** How far "local" reaches in the radar and in the usual price. */
export const LOCAL_RADIUS_KM = 35;

const DAY_MS = 86_400_000;

/** Whether a price was reported or confirmed within the last day. */
export function isNews(entry: Pick<PriceEntry, 'updatedAt' | 'checkedAt'>, now: Date): boolean {
  return now.getTime() - Date.parse(entry.checkedAt ?? entry.updatedAt) < DAY_MS;
}

/** The usual price of a fuel: the median nearby or, with too few prices there, in all of Finland. 0 when there are none. */
export function usualPrice(
  stations: Station[],
  fuelType: FuelType,
  at: { lat: number; lng: number },
  radiusKm = LOCAL_RADIUS_KM
): number {
  const priced = stations.filter((s) => s.prices[fuelType]);
  const nearby = priced.filter((s) => estimateRoadKm(at.lat, at.lng, s.lat, s.lng) <= radiusKm);
  const compared = nearby.length >= 2 ? nearby : priced;
  return Number(median(compared.map((s) => s.prices[fuelType]!.price)).toFixed(3));
}

/** `history` has to be from the same area; without one the radar only knows today's prices. */
export function analyzePriceHikeRadar(
  evaluated: EvaluatedStation[],
  history: CycleDayPoint[],
  radiusKm = LOCAL_RADIUS_KM,
  lang: Language = 'en',
  now = new Date()
): HikeRadarAnalysis {
  const pool = evaluated.filter(
    (e) =>
      e.hasPrice &&
      e.priceEntry &&
      e.antiTroll.status !== 'suspected_troll' &&
      e.distanceKm <= radiusKm
  );

  const todayDow = finnishWeekday(now);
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

  const isEv = pool[0]?.fuelType === 'EV' || evaluated[0]?.fuelType === 'EV';

  // One price has nothing to be compared with
  if (pool.length < 2) {
    return {
      hasLiveData: false,
      riskScore: 0,
      verdict: 'watch',
      headline:
        lang === 'fi' ? 'Odotetaan live-hintailmoituksia' : 'Waiting for live price reports',
      summary: isEv
        ? lang === 'fi'
          ? `Tutka tarvitsee vähintään kaksi lataushintaa ${radiusKm} km säteeltä.`
          : `The radar needs at least two charging prices within ${radiusKm} km.`
        : lang === 'fi'
        ? `Tutka tarvitsee vähintään kaksi hintaa ${radiusKm} km säteeltä. Ilmoita lähiaseman tolppahinta, niin se käynnistyy.`
        : `The radar needs at least two prices within ${radiusKm} km. Report a pump price nearby to start it.`,
      spikingStations: [],
      holdoutStations: [],
      holdoutBestStation: null,
      avgSpikeCents: 0,
      localMedianNow: 0,
      nextPredictedHikeLabel,
    };
  }

  const riseEur = (e: EvaluatedStation) => {
    const entry = e.priceEntry;
    return entry && isNews(entry, now) ? entry.price - entry.previousPrice : 0;
  };

  const spikingStations = pool
    .filter((e) => riseEur(e) >= 0.065)
    .sort((a, b) => {
      const difference = riseEur(b) - riseEur(a);
      return Math.abs(difference) > 0.005 ? difference : a.distanceKm - b.distanceKm;
    });

  const holdoutStations = pool
    .filter((e) => riseEur(e) < 0.04)
    .sort((a, b) => a.trueTotalCostEur - b.trueTotalCostEur);

  const avgSpikeCents =
    spikingStations.length > 0
      ? Number(
          ((spikingStations.reduce((sum, e) => sum + riseEur(e), 0) / spikingStations.length) * 100).toFixed(1)
        )
      : 0;

  const localMedianNow = Number(median(pool.map((e) => e.pumpPrice)).toFixed(3));
  const cycle14DayLow =
    history.length > 0 ? Math.min(...history.map((h) => h.minPrice)) : localMedianNow;

  let riskScore = isEv ? 16 : 26;
  if (!isEv) {
    if (todayDow === 2) {
      riskScore += 36;
    } else if (todayDow === 1) {
      riskScore += 18;
    } else if (todayDow === 3) {
      riskScore += 28;
    } else if (todayDow === 0) {
      riskScore += 8;
    }
  }

  riskScore += Math.min(55, spikingStations.length * 24);
  if (!isEv && history.length >= 2 && localMedianNow <= cycle14DayLow + 0.035) {
    riskScore += 14;
  }

  riskScore = Math.max(5, Math.min(99, riskScore));

  const fmtPrice = (v: number) => (lang === 'fi' ? v.toFixed(3).replace('.', ',') : v.toFixed(3));
  const fmtCents = (v: number) => (lang === 'fi' ? v.toFixed(1).replace('.', ',') : v.toFixed(1));
  const pUnit = isEv ? '€/kWh' : '€/L';
  const cUnitFi = isEv ? 'snt/kWh' : 'snt/L';
  const cUnitEn = isEv ? 'c/kWh' : 'c/L';

  let verdict: HikeRadarAnalysis['verdict'] = 'watch';
  let headline = isEv
    ? lang === 'fi'
      ? 'Lataushinnat vakaat lähelläsi'
      : 'Charging prices holding steady'
    : lang === 'fi'
    ? 'Hinnat vakaat — hyvä hetki suunnitella tankkaus'
    : 'Prices holding steady — good window to plan a fill';
  let summary = isEv
    ? lang === 'fi'
      ? 'Lähialueen pikalataushinnat ovat vakaat. Vertaa myös yllä näkyvää pörssisähköä kotilataukseen.'
      : 'Nearby fast-charging tariffs are steady. Compare with live spot electricity above for home charging.'
    : lang === 'fi'
    ? 'Lähiasemien hinnat ovat vakaat. Ketjujen yhteistä nousuaaltoa ei ole vielä havaittu.'
    : 'Local stations are holding steady. No sudden chain-wide hike detected yet.';

  const holdoutBestStation = holdoutStations[0] ?? null;

  if (spikingStations.length >= 2 || riskScore >= 72) {
    verdict = 'fill_now';
    if (lang === 'fi') {
      headline =
        spikingStations.length >= 2
          ? `Hintanousuaalto käynnissä (${spikingStations.length} asemaa nousi)`
          : isEv
          ? 'Lataa tänään — hinnat nousussa'
          : 'Tankkaa tänään — nousuikkuna lähestyy';
      summary = !holdoutBestStation
        ? isEv
          ? 'Useampi lähilatausasema on nostanut hintaa.'
          : 'Useampi lähiasema on nostanut hintaa. Tankkaa ennen kuin loputkin seuraavat perässä.'
        : spikingStations.length >= 2
        ? `${holdoutBestStation.station.name} ei ole nostanut hintaa (${fmtPrice(
            holdoutBestStation.effectivePrice
          )} ${pUnit} alennuksillasi). Muualla lähellä hinnat nousivat keskimäärin ${fmtCents(avgSpikeCents)} ${cUnitFi}.`
        : `Hinnat nousevat usein keskellä viikkoa. Lähistön edullisin on nyt ${
            holdoutBestStation.station.name
          } (${fmtPrice(holdoutBestStation.effectivePrice)} ${pUnit} alennuksillasi).`;
    } else {
      headline =
        spikingStations.length >= 2
          ? `Price hike wave detected (${spikingStations.length} stations jumped)`
          : isEv
          ? 'Charge today — prices rising'
          : 'Fill up today — hike window approaching';
      summary = !holdoutBestStation
        ? isEv
          ? 'Multiple chargers in your area have raised prices.'
          : 'Multiple stations in your area have spiked. Fill up before the remaining ones follow.'
        : spikingStations.length >= 2
        ? `${holdoutBestStation.station.name} hasn't raised its price (${fmtPrice(
            holdoutBestStation.effectivePrice
          )} ${pUnit} with your discounts). Elsewhere nearby prices rose by ${fmtCents(avgSpikeCents)} ${cUnitEn} on average.`
        : `Prices often rise mid-week. The cheapest nearby right now is ${
            holdoutBestStation.station.name
          } (${fmtPrice(holdoutBestStation.effectivePrice)} ${pUnit} with your discounts).`;
    }
  } else if (!isEv && history.length >= 2 && riskScore <= 35 && localMedianNow > cycle14DayLow + 0.06) {
    verdict = 'wait';
    const aboveLow = fmtCents((localMedianNow - cycle14DayLow) * 100);
    headline =
      lang === 'fi' ? 'Odota hetki, jos tankissa riittää' : 'Hold off if your tank allows';
    summary =
      lang === 'fi'
        ? `Lähiasemien hinnat ovat ${aboveLow} ${cUnitFi} yli kahden viikon alimman. Ne laskevat usein ennen seuraavaa viikkonousua.`
        : `Prices nearby are ${aboveLow} ${cUnitEn} above the lowest of the past two weeks. They often come down before the next mid-week rise.`;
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
    nextPredictedHikeLabel,
  };
}
