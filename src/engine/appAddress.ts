import { FUEL_LABELS, type ActiveTab, type FuelType } from '../types/fuel';

/** What the app shows: a page, and maybe a station or driver profile over it. */
export interface AppPlace {
  tab: ActiveTab;
  stationId: string | null;
  driverHandle?: string | null;
  townSlug?: string | null;
}

const PATHS: Record<ActiveTab, string> = {
  map: '/',
  route: '/reitti',
  radar: '/tutka',
  ranks: '/liiga',
  lounge: '/baari',
  discounts: '/edut',
  garage: '/auto',
  settings: '/asetukset',
  me: '/mina',
  points: '/pisteet',
  driver: '/kuski',
  privacy: '/tietosuoja',
  terms: '/ehdot',
  town: '/hinnat',
  drive: '/ajo',
};

const STATION_ID = /^[\w-]+$/;
const DRIVER_HANDLE = /^[\p{L}\p{N}._-]{2,32}$/u;
const TOWN_SLUG = /^[\p{L}\p{N}-]{2,48}$/u;

export const isTab = (value: unknown): value is ActiveTab =>
  typeof value === 'string' && Object.keys(PATHS).includes(value);

const isFuel = (value: string | null): value is FuelType =>
  value !== null && Object.keys(FUEL_LABELS).includes(value);

/** Reads /asema/<id>, /kuski/<handle>, /ilmoita, the pages, and the older links /?station=<id>&fuel=<fuel>. */
export function readAddress(url: URL): {
  place: AppPlace;
  fuel: FuelType | null;
  openReport?: boolean;
} {
  const wanted = url.searchParams.get('fuel');
  const fuel = isFuel(wanted) ? wanted : null;
  if (url.pathname === '/ilmoita' || url.pathname === '/ilmoita/') {
    return { place: { tab: 'map', stationId: null }, fuel, openReport: true };
  }
  const stationId =
    url.pathname === '/'
      ? url.searchParams.get('station')
      : url.pathname.match(/^\/asema\/([^/]+)$/)?.[1];
  if (stationId && STATION_ID.test(stationId)) return { place: { tab: 'map', stationId }, fuel };

  const rawDriver = url.pathname.match(/^\/kuski\/([^/]+)$/)?.[1];
  if (rawDriver) {
    try {
      const decoded = decodeURIComponent(rawDriver).trim();
      if (DRIVER_HANDLE.test(decoded)) {
        return { place: { tab: 'driver', stationId: null, driverHandle: decoded }, fuel };
      }
    } catch {
      // Malformed percent-encoding falls through to map
    }
    return { place: { tab: 'map', stationId: null }, fuel };
  }

  const rawTown = url.pathname.match(/^\/hinnat\/([^/]+)$/)?.[1];
  if (rawTown) {
    try {
      const decoded = decodeURIComponent(rawTown).trim().toLowerCase();
      if (TOWN_SLUG.test(decoded)) {
        return { place: { tab: 'town', stationId: null, townSlug: decoded }, fuel };
      }
    } catch {
      // Malformed percent-encoding falls through to map
    }
    return { place: { tab: 'map', stationId: null }, fuel };
  }

  const tab = Object.keys(PATHS).find(
    (t) => isTab(t) && t !== 'driver' && t !== 'town' && PATHS[t] === url.pathname
  );
  return { place: { tab: isTab(tab) ? tab : 'map', stationId: null }, fuel };
}

export function writeAddress(place: AppPlace): string {
  if (place.stationId) return `/asema/${place.stationId}`;
  if (place.tab === 'driver' && place.driverHandle) {
    return `/kuski/${encodeURIComponent(place.driverHandle)}`;
  }
  if (place.tab === 'town' && place.townSlug) {
    return `/hinnat/${encodeURIComponent(place.townSlug)}`;
  }
  return PATHS[place.tab];
}

/** The link that a driver shares. */
export function stationLink(origin: string, stationId: string, fuel: FuelType): string {
  return `${origin}${writeAddress({ tab: 'map', stationId })}?fuel=${fuel}`;
}
