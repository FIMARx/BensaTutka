import type { FuelType } from '../types/fuel';
import { HIGHEST_PRICE, LOWEST_PRICE } from './fuelMath';
import { ALL_FUELS } from './priceReport';

export const VISIT_COOLDOWN_MS = 3 * 60 * 60_000;

export interface PriceCheckItem {
  fuelType: FuelType;
  answer: 'right' | 'wrong' | 'new';
  price?: number;
  reportId: number | null;
}

export interface PriceCheckRequest {
  stationId: string;
  checks: PriceCheckItem[];
  atStation: boolean;
  photo: boolean;
  seenAt?: string | null;
}

export interface CheckLineResult {
  fuelType: FuelType;
  result:
    | 'right'
    | 'wrong'
    | 'new'
    | 'already_checked'
    | 'own_price'
    | 'price_changed'
    | 'no_price'
    | 'not_at_station';
  reason: 'checked_recently' | null;
  points: number;
}

export interface EarnedPoint {
  reason: string;
  points: number;
  waiting: boolean;
  fuelType: FuelType | null;
  detail: string | null;
}

export interface CheckPricesResult {
  atStation: boolean;
  lines: CheckLineResult[];
  earned: EarnedPoint[];
  points: number;
  waiting: number;
  dailyLimit: boolean;
  newTown: string | null;
  wasOld: boolean;
}

export interface ScreenPriceSnapshot {
  price: number;
  reportId: number | null;
}

export function buildChecks(input: {
  prices: Partial<Record<FuelType, ScreenPriceSnapshot>>;
  changes?: Partial<Record<FuelType, number>>;
  mode: 'allRight' | 'changes' | 'wrong';
  wrongFuel?: FuelType;
  atStation: boolean;
  ownReportIds?: ReadonlySet<number> | ReadonlyArray<number>;
}): PriceCheckItem[] {
  const { prices, changes = {}, mode, wrongFuel, atStation } = input;
  const ownSet =
    input.ownReportIds instanceof Set
      ? input.ownReportIds
      : new Set(input.ownReportIds ?? []);

  const isOwn = (reportId: number | null) => reportId !== null && ownSet.has(reportId);

  if (mode === 'wrong') {
    if (!wrongFuel) return [];
    const entry = prices[wrongFuel];
    if (!entry) return [];
    return [{ fuelType: wrongFuel, answer: 'wrong', reportId: entry.reportId }];
  }

  if (mode === 'allRight') {
    if (!atStation) return [];
    const checks: PriceCheckItem[] = [];
    for (const fuelType of ALL_FUELS) {
      const entry = prices[fuelType];
      if (!entry) continue;
      if (isOwn(entry.reportId)) {
        checks.push({ fuelType, answer: 'new', price: entry.price, reportId: entry.reportId });
      } else {
        checks.push({ fuelType, answer: 'right', reportId: entry.reportId });
      }
    }
    return checks;
  }

  // mode === 'changes'
  const checks: PriceCheckItem[] = [];
  for (const fuelType of ALL_FUELS) {
    const entry = prices[fuelType];
    const changedPrice = changes[fuelType];
    if (changedPrice !== undefined) {
      checks.push({
        fuelType,
        answer: 'new',
        price: changedPrice,
        reportId: entry?.reportId ?? null,
      });
    } else if (atStation && entry) {
      if (isOwn(entry.reportId)) {
        checks.push({ fuelType, answer: 'new', price: entry.price, reportId: entry.reportId });
      } else {
        checks.push({ fuelType, answer: 'right', reportId: entry.reportId });
      }
    }
  }
  return checks;
}

/** Steps a fuel price by `cents` (−5, −1, +1, +5), clamped to valid Finnish pump bounds. */
export function stepPrice(price: number, fuelType: FuelType, cents: number): number {
  const next = price + cents / 100;
  const clamped = Math.min(HIGHEST_PRICE, Math.max(LOWEST_PRICE[fuelType], next));
  return Number(clamped.toFixed(3));
}

export interface DismissedPrompt {
  stationId: string;
  at: number; // ms
}

/**
 * Decides whether to gently ask "Are these prices still right?" at the station:
 * only when at the station, only once per visit after dismissing, and only when at least
 * one expected fuel is missing or was last checked 3+ hours ago.
 */
export function shouldAsk(input: {
  at: { stationId: string; stoppedAt: number } | null;
  station: {
    id: string;
    supportsRe85?: boolean;
    prices: Partial<Record<FuelType, { updatedAt: string; checkedAt?: string }>>;
  } | null;
  dismissed: DismissedPrompt | null;
  now: number;
}): boolean {
  const { at, station, dismissed, now } = input;
  if (!at || !station || at.stationId !== station.id) return false;
  if (dismissed && dismissed.stationId === station.id && now - dismissed.at < VISIT_COOLDOWN_MS) {
    return false;
  }

  const expectedFuels: FuelType[] =
    station.supportsRe85 || Boolean(station.prices.RE85)
      ? ['95E10', '98E5', 'diesel', 'RE85']
      : ['95E10', '98E5', 'diesel'];

  for (const fuel of expectedFuels) {
    const entry = station.prices[fuel];
    if (!entry) return true;
    const checkedIso = entry.checkedAt ?? entry.updatedAt;
    const checkedMs = Date.parse(checkedIso);
    if (!Number.isFinite(checkedMs) || now - checkedMs >= VISIT_COOLDOWN_MS) {
      return true;
    }
  }

  return false;
}
