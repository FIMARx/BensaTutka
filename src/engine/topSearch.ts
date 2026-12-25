import type { CityHub, Station } from '../types/fuel';
import { plain, quickPlaces } from './placeSearch';

const MOST = 4;

/** What the search field over the map offers: stations and places, without asking a server. */
export function topSearch(
  query: string,
  stations: Station[]
): { stations: Station[]; places: CityHub[] } {
  const text = plain(query);
  if (text.length < 2) return { stations: [], places: [] };

  const words = text.split(/\s+/);
  const matches = stations.filter((s) => {
    const all = plain(`${s.name} ${s.city} ${s.address}`);
    return words.every((word) => all.includes(word));
  });
  const comesFirst = (s: Station) => plain(s.city).startsWith(text) || plain(s.name).startsWith(text);
  return {
    stations: [...matches.filter(comesFirst), ...matches.filter((s) => !comesFirst(s))].slice(0, MOST),
    places: quickPlaces(query).slice(0, MOST),
  };
}
