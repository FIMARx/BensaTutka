import { KNOWN_PLACES } from '../data/finlandPlaces';
import type { CityHub } from '../types/fuel';

const MOST_PLACES = 8;

/** Lower case without accents, so that "jyvaskyla" finds Jyväskylä. */
export const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

const beginsWith = (place: CityHub, query: string) => plain(place.name).startsWith(plain(query));

/** Known places for a text, without asking a server. Without a text the biggest towns. */
export function quickPlaces(query: string): CityHub[] {
  const text = plain(query);
  if (!text) return KNOWN_PLACES.slice(0, MOST_PLACES);
  const matches = KNOWN_PLACES.filter((p) => plain(p.name).includes(text) || plain(p.region).includes(text));
  return [
    ...matches.filter((p) => beginsWith(p, query)),
    ...matches.filter((p) => !beginsWith(p, query)),
  ].slice(0, MOST_PLACES);
}

/** The same name a few kilometres apart is one place; in another town it is another place. */
const isSamePlace = (a: CityHub, b: CityHub) =>
  plain(a.name) === plain(b.name) && Math.abs(a.lat - b.lat) < 0.05 && Math.abs(a.lng - b.lng) < 0.1;

/** Known places and the ones the online search found, best matches first. */
export function joinPlaces(query: string, online: CityHub[]): CityHub[] {
  const known = quickPlaces(query);
  const joined: CityHub[] = [];
  for (const place of [
    ...known.filter((p) => beginsWith(p, query)),
    ...online,
    ...known.filter((p) => !beginsWith(p, query)),
  ]) {
    if (!joined.some((other) => isSamePlace(other, place))) joined.push(place);
  }
  return joined.slice(0, MOST_PLACES);
}

/**
 * The place meant by a typed text when the driver confirms it without picking one from the list.
 * 'wait': the online search can still find a better one. null: nothing was typed.
 */
export function placeFor(
  typed: string,
  places: CityHub[],
  hasSearched: boolean
): CityHub | 'wait' | 'unknown' | null {
  if (!typed.trim()) return null;
  const best = places.at(0);
  if (best && (hasSearched || beginsWith(best, typed))) return best;
  return hasSearched ? 'unknown' : 'wait';
}
