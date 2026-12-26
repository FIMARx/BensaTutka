import type { EvaluatedStation, Station } from '../types/fuel';

const DAY_MS = 24 * 3_600_000;

export function slugifyTown(city: string): string {
  return city
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/å/g, 'a')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function resolveTownName(stations: Station[], slug: string): string | null {
  const target = slugifyTown(slug);
  if (!target) return null;
  for (const s of stations) {
    if (s.city && slugifyTown(s.city) === target) return s.city;
  }
  return null;
}

export interface TownFreshness {
  town: string;
  slug: string;
  totalStations: number;
  checkedWithin24h: number;
  percent: number;
  uncheckedIds: string[];
}

export function computeTownFreshness(
  evaluated: EvaluatedStation[],
  townName: string,
  nowMs = Date.now()
): TownFreshness {
  const targetSlug = slugifyTown(townName);
  const inTown = evaluated.filter((e) => slugifyTown(e.station.city) === targetSlug);
  let checkedWithin24h = 0;
  const uncheckedIds: string[] = [];

  for (const item of inTown) {
    const entry = item.priceEntry;
    const ts = entry ? Date.parse(entry.checkedAt ?? entry.updatedAt) : NaN;
    if (item.hasPrice && Number.isFinite(ts) && nowMs - ts <= DAY_MS) {
      checkedWithin24h += 1;
    } else {
      uncheckedIds.push(item.station.id);
    }
  }

  const totalStations = inTown.length;
  const percent = totalStations > 0 ? Math.round((checkedWithin24h / totalStations) * 100) : 0;

  return {
    town: inTown[0]?.station.city ?? townName,
    slug: targetSlug,
    totalStations,
    checkedWithin24h,
    percent,
    uncheckedIds,
  };
}
