import { FUEL_LABELS, type ActiveTab, type FuelType } from '../types/fuel';

/** What the app shows: a page, and maybe a station over it. */
export interface AppPlace {
  tab: ActiveTab;
  stationId: string | null;
}

const PATHS: Record<ActiveTab, string> = {
  map: '/',
  route: '/reitti',
  radar: '/tutka',
  ranks: '/liiga',
  discounts: '/edut',
  garage: '/auto',
  settings: '/asetukset',
  me: '/mina',
  points: '/pisteet',
};

const STATION_ID = /^[\w-]+$/;

export const isTab = (value: unknown): value is ActiveTab =>
  typeof value === 'string' && Object.keys(PATHS).includes(value);

const isFuel = (value: string | null): value is FuelType =>
  value !== null && Object.keys(FUEL_LABELS).includes(value);

/** Reads /asema/<id>, the pages, and the older links /?station=<id>&fuel=<fuel>. */
export function readAddress(url: URL): { place: AppPlace; fuel: FuelType | null } {
  const wanted = url.searchParams.get('fuel');
  const fuel = isFuel(wanted) ? wanted : null;
  const stationId =
    url.pathname === '/'
      ? url.searchParams.get('station')
      : url.pathname.match(/^\/asema\/([^/]+)$/)?.[1];
  if (stationId && STATION_ID.test(stationId)) return { place: { tab: 'map', stationId }, fuel };

  const tab = Object.keys(PATHS).find((t) => isTab(t) && PATHS[t] === url.pathname);
  return { place: { tab: isTab(tab) ? tab : 'map', stationId: null }, fuel };
}

export function writeAddress(place: AppPlace): string {
  return place.stationId ? `/asema/${place.stationId}` : PATHS[place.tab];
}

/** The link that a driver shares. */
export function stationLink(origin: string, stationId: string, fuel: FuelType): string {
  return `${origin}${writeAddress({ tab: 'map', stationId })}?fuel=${fuel}`;
}
