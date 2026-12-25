import type { FuelType, PriceEntry } from '../types/fuel';

/** Station id → fuel grade → current price. */
export type LivePrices = Record<string, Partial<Record<FuelType, PriceEntry>>>;

export interface PriceChange {
  stationId: string;
  fuelType: FuelType;
  /** null when the price was removed */
  entry: PriceEntry | null;
}

export function applyPriceChanges(prices: LivePrices, changes: PriceChange[]): LivePrices {
  const next = { ...prices };
  for (const { stationId, fuelType, entry } of changes) {
    const grades = { ...next[stationId] };
    if (entry) grades[fuelType] = entry;
    else delete grades[fuelType];
    next[stationId] = grades;
  }
  return next;
}

export function countPrices(prices: LivePrices): number {
  return Object.values(prices).reduce((sum, grades) => sum + Object.keys(grades).length, 0);
}
