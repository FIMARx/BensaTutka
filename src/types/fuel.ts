export type FuelType = '95E10' | '98E5' | 'diesel' | 'RE85' | 'HVO' | 'CNG' | 'LPO' | 'EV';
export type EvChargeType = 'DC' | 'AC';

export const PRIMARY_FUELS: FuelType[] = ['95E10', '98E5', 'diesel', 'RE85'];
export const EXTRA_FUELS: FuelType[] = ['HVO', 'CNG', 'LPO', 'EV'];

export type StationBrand = 'Neste' | 'Neste Express' | 'St1' | 'ABC' | 'SEO' | 'Other';

export type StationPerk =
  | '24_7'
  | 'car_wash'
  | 'touchless_wash'
  | 'free_air'
  | 'vacuum'
  | 'high_flow_diesel'
  | 'shop_cafe'
  | 'ev_fast';

export type TrustStatus = 'verified' | 'caution' | 'suspected_troll';

export type ThemePreference = 'system' | 'dark' | 'light';

export type ActiveTab =
  | 'map'
  | 'route'
  | 'radar'
  | 'ranks'
  | 'lounge'
  | 'discounts'
  | 'garage'
  | 'settings'
  | 'me'
  | 'points'
  | 'driver'
  | 'privacy'
  | 'terms'
  | 'town'
  | 'drive';

export type RankTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'emerald'
  | 'crystal'
  | 'master'
  | 'champion'
  | 'titan'
  | 'legend';

export type RankDivision = 'III' | 'II' | 'I' | null;

export type BadgeId =
  | 'contributor'
  | 'pylon_sniper'
  | 'bounty_hunter'
  | 'troll_slayer'
  | 'explorer'
  | 'mayor'
  | 'week_warrior'
  | 'tank_master';

export interface DriverAccount {
  id: string;
  email: string;
  handle: string;
  emailVerified?: boolean;
  trustScore: number;
  avatarDataUrl?: string;
}

export interface FillUpLog {
  id: string;
  carId: string;
  stationId?: string;
  stationName: string;
  fuelType: FuelType;
  liters: number;
  pricePerLiter: number;
  totalEur: number;
  savedVsMedianEur: number;
  odometerKm?: number;
  loggedAt: string;
}

export interface XpCelebrationEvent {
  id: number;
  xpGained: number;
  title: string;
  subtitle: string;
  reasons: string[];
  pointLines?: Array<{ key: string; label: string; points: number }>;
  waitingPoints?: number;
  dailyLimitReached?: boolean;
  leveledUp?: boolean;
  newLevel?: number;
  promotedTier?: RankTierId;
  promotedLabel?: string;
  newTownUnlocked?: string;
  claimedMayorStation?: string;
  completedQuests?: string[];
  unlockedBadges: BadgeId[];
  isBounty?: boolean;
}

export interface PriceEntry {
  price: number;
  previousPrice: number;
  updatedAt: string; // ISO timestamp
  /** Last time someone checked or confirmed this price; defaults to updatedAt on older backends. */
  checkedAt?: string;
  /** 'disputed' when multiple drivers called it wrong; defaults to 'ok' on older backends. */
  status?: 'ok' | 'disputed';
  /** The report it came from; null for an earlier price that was brought back. */
  reportId: number | null;
  /** Public driver handle when reported by a signed-in user; null/undefined for guests or feeds. */
  reporterHandle?: string | null;
  /** True when reported anonymously by a guest without signing in. */
  isGuest?: boolean;
  confirmations: number;
  flags: number;
  photoVerified: boolean;
  gpsVerified: boolean;
  source: 'community' | 'photo_ocr' | 'station_feed';
}

export interface Station {
  id: string;
  name: string;
  brand: StationBrand;
  city: string;
  region: string;
  address: string;
  lat: number;
  lng: number;
  perks: StationPerk[];
  prices: Partial<Record<FuelType, PriceEntry>>;
  supportsRe85?: boolean;
  supportsHvo?: boolean;
  supportsCng?: boolean;
  supportsLpo?: boolean;
  isOsmLive?: boolean;
  /** Live EV charging hub metadata from Fintraffic Digitraffic (CC BY 4.0) */
  evMaxKw?: number;
  evConnectors?: number;
  evAcMaxKw?: number;
  evAcConnectors?: number;
  evOperator?: string;
  evDcPriceEur?: number;
  evAcPriceEur?: number;
  evDcStartFeeEur?: number;
  evDcTimeFeeEurMin?: number;
  evDcTimeFreeMin?: number;
  evAcStartFeeEur?: number;
  evAcTimeFeeEurMin?: number;
  evAcTimeFreeMin?: number;
  evActiveMode?: EvChargeType;
  evSyncedAt?: string;
  isEvFeed?: boolean;
}

export interface CarProfile {
  id: string;
  name: string;
  make: string;
  model: string;
  fuelType: FuelType;
  /** Preferred EV charging type on map/rankings (defaults to 'DC') */
  evChargeType?: EvChargeType;
  consumptionPer100km: number;
  tankLiters: number;
  typicalFillLiters: number;
  hourlyTimeValueEur: number;
  winterMode?: boolean;
}

export interface LoyaltyWallet {
  st1WayEnabled: boolean;
  st1WayCentsPerLiter: number;
  nesteAppEnabled: boolean;
  nesteCentsPerLiter: number;
  kPlussaEnabled: boolean;
  kPlussaCentsPerLiter: number;
  abcMobileEnabled: boolean;
  sBonusPercent: number;
  sMaksutapaetu: boolean;
  seoCardEnabled: boolean;
  seoCentsPerLiter: number;
  includeCashbackAndPoints: boolean;
  annualKm: number;
  /** Optional EV charging campaign / promo discount (e.g. Lidl Plus -30% coupon, Ionity Passport). */
  evPromoEnabled?: boolean;
  evPromoOperator?: string;
  evPromoDiscountPercent?: number;
  evPromoLabel?: string;
}

export interface AlertSettings {
  hikeContagionEnabled: boolean;
  targetPriceEnabled: boolean;
  targetEffectivePriceByFuel: Record<FuelType, number>;
  targetRadiusKm: number;
  localLowAlertEnabled: boolean;
  browserNotificationsEnabled: boolean;
}

/** What a signed-in driver keeps on the server. */
export interface Garage {
  cars: CarProfile[];
  activeCarId: string;
  wallet: LoyaltyWallet;
  alertSettings: AlertSettings;
  favoriteStationIds: string[];
}

export interface AntiTrollAssessment {
  status: TrustStatus;
  score: number; // 0..100 confidence
  localMedian: number;
  /** Which prices the median is from; null when there was nothing to compare with */
  medianOf: 'local' | 'national' | null;
  deviationEur: number;
  zScore: number;
  reasons: string[];
}

export interface LoyaltyBreakdown {
  totalDiscountEurPerLiter: number;
  labels: string[];
}

export interface EvaluatedStation {
  station: Station;
  fuelType: FuelType;
  hasPrice: boolean;
  priceEntry: PriceEntry | null;
  pumpPrice: number;
  effectivePrice: number;
  loyalty: LoyaltyBreakdown;
  distanceKm: number;
  detourDistanceKm: number;
  detourMinutes: number;
  routeProgressKm?: number;
  routeProgressRatio?: number;
  routeEtaMinutes?: number;
  fillCostEur: number;
  detourFuelCostEur: number;
  detourTimeCostEur: number;
  trueTotalCostEur: number;
  /** EV charging power & fee breakdown for the active charging mode (DC or AC). */
  evPowerKw?: number;
  evChargeMinutes?: number;
  evStartFeeEur?: number;
  evTimeFeeEurMin?: number;
  evTimeFreeMin?: number;
  evTimeFeeCostEur?: number;
  evExtraFeesEur?: number;
  netSavingsVsLocalMedianEur: number;
  netSavingsVsNearestEur: number;
  isDetourTrap: boolean;
  detourTrapLossEur?: number;
  detourTrapReason?: string;
  antiTroll: AntiTrollAssessment;
  rank: number;
  isBestDeal: boolean;
  onRoute?: boolean;
}

export interface CityHub {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
}

export interface ActiveRoute {
  from: CityHub;
  to: CityHub;
  coordinates: [number, number][]; // [lng, lat]
  distanceKm: number;
  durationMin: number;
  maxDetourKm: number;
  isLiveOsrm: boolean;
}

export interface CycleDayPoint {
  dayLabel: string;
  weekday: string;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  dateIso: string;
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
  isHikeDay: boolean;
}

export interface HikeRadarAnalysis {
  hasLiveData: boolean;
  riskScore: number; // 0..100
  verdict: 'fill_now' | 'watch' | 'wait';
  headline: string;
  summary: string;
  spikingStations: EvaluatedStation[];
  holdoutStations: EvaluatedStation[];
  holdoutBestStation: EvaluatedStation | null;
  avgSpikeCents: number;
  /** 0 when fewer than two prices are known nearby */
  localMedianNow: number;
  nextPredictedHikeLabel: string;
}

export const FUEL_LABELS: Record<
  FuelType,
  { short: string; shortEn?: string; full: string; fullEn?: string; color: string }
> = {
  '95E10': { short: '95E10', full: '95E10 bensiini', fullEn: '95E10 petrol', color: '#10B981' },
  '98E5': { short: '98E5', full: '98E5 bensiini', fullEn: '98E5 high-octane petrol', color: '#3B82F6' },
  diesel: { short: 'Diesel', full: 'Diesel / Pro Diesel', color: '#64748B' },
  RE85: { short: 'RE85', full: 'RE85-bioetanoli', fullEn: 'RE85 bioethanol', color: '#8B5CF6' },
  HVO: { short: 'HVO', full: 'Biodiesel / Neste MY (HVO)', color: '#16A34A' },
  CNG: { short: 'Kaasu', shortEn: 'Biogas', full: 'Biokaasu / CNG', fullEn: 'Biogas / CNG', color: '#0EA5E9' },
  LPO: { short: 'MPÖ', shortEn: 'Red diesel', full: 'Moottoripolttoöljy (MPÖ)', fullEn: 'Red diesel (LPO)', color: '#D97706' },
  EV: { short: 'Sähkö', shortEn: 'EV', full: 'Sähköauton lataus (€/kWh)', fullEn: 'EV charging (€/kWh)', color: '#EAB308' },
};

export function fuelShortLabel(fuel: FuelType, lang: 'fi' | 'en'): string {
  const entry = FUEL_LABELS[fuel];
  return lang === 'en' && entry.shortEn ? entry.shortEn : entry.short;
}

export function fuelFullLabel(fuel: FuelType, lang: 'fi' | 'en'): string {
  const entry = FUEL_LABELS[fuel];
  return lang === 'en' && entry.fullEn ? entry.fullEn : entry.full;
}

export function fuelPriceUnit(fuel: FuelType): string {
  return fuel === 'EV' ? '€/kWh' : '€/L';
}

/** Pure biogas/CNG stations (e.g. Gasum, Roihu) that do not sell petrol or diesel. */
export function isCngOnlyStation(station: Station): boolean {
  return Boolean(
    station.supportsCng &&
      station.brand === 'Other' &&
      !station.supportsRe85 &&
      !station.supportsHvo &&
      !station.supportsLpo &&
      !station.prices['95E10'] &&
      !station.prices['98E5'] &&
      !station.prices.diesel &&
      !station.prices.RE85 &&
      !station.prices.HVO &&
      !station.prices.LPO
  );
}

export const BRAND_COLORS: Record<StationBrand, string> = {
  Neste: '#005AA0',
  'Neste Express': '#0EA5E9',
  St1: '#E11D48',
  ABC: '#F59E0B',
  SEO: '#2563EB',
  Other: '#6B7280',
};

export const PERK_META: Record<StationPerk, { label: string; short: string }> = {
  '24_7': { label: '24/7 Open', short: '24/7' },
  car_wash: { label: 'Car Wash', short: 'Wash' },
  touchless_wash: { label: 'Touchless Wash', short: 'Touchless' },
  free_air: { label: 'Free Tire Air', short: 'Air' },
  vacuum: { label: 'Vacuum Bay', short: 'Vacuum' },
  high_flow_diesel: { label: 'High-Flow Diesel', short: 'Hi-Flow' },
  shop_cafe: { label: 'Shop & Coffee', short: 'Shop' },
  ev_fast: { label: 'EV Fast Charge', short: 'EV' },
};
