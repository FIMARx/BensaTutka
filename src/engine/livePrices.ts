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

function entryTimeMs(entry: PriceEntry | undefined): number {
  if (!entry) return 0;
  const ts = Date.parse(entry.checkedAt ?? entry.updatedAt);
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Merges a newly fetched full snapshot (`incoming`) over `current` without letting
 * a stale CDN/edge snapshot wipe out fresher prices the user just submitted or refreshed.
 */
export function mergeLiveSnapshot(
  current: LivePrices,
  incoming: LivePrices,
  recentDirectFetches: ReadonlyMap<string, number>,
  nowMs = Date.now(),
  graceMs = 180_000
): LivePrices {
  const next: LivePrices = { ...incoming };
  for (const [stationId, curGrades] of Object.entries(current)) {
    const directAt = recentDirectFetches.get(stationId);
    const isRecentlyFetchedDirectly = directAt !== undefined && nowMs - directAt <= graceMs;
    const incGrades = next[stationId];

    for (const [fuel, curEntry] of Object.entries(curGrades) as Array<[FuelType, PriceEntry | undefined]>) {
      if (!curEntry) continue;
      const incEntry = incGrades?.[fuel];
      const curTs = entryTimeMs(curEntry);
      const incTs = entryTimeMs(incEntry);

      // Keep the current entry if it is strictly newer than the cached snapshot,
      // OR if it was directly read from Supabase moments ago and isn't in the cached snapshot yet.
      const keepCurrent =
        (incEntry && curTs > incTs) ||
        (!incEntry && isRecentlyFetchedDirectly);

      if (keepCurrent) {
        next[stationId] = { ...next[stationId], [fuel]: curEntry };
      }
    }
  }
  return next;
}
