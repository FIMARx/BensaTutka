import type { AlertSettings, CarProfile, FillUpLog, Garage, LoyaltyWallet } from '../types/fuel';

/** A garage as stored on the server: older ones can lack settings that were added later. */
export interface SavedGarage {
  cars?: CarProfile[];
  activeCarId?: string | null;
  wallet?: Partial<LoyaltyWallet>;
  alertSettings?: Partial<AlertSettings>;
  favoriteStationIds?: string[];
}

export function applySavedGarage(local: Garage, saved: SavedGarage): Garage {
  const cars = saved.cars?.length ? saved.cars : local.cars;
  return {
    cars,
    activeCarId: (cars.find((c) => c.id === saved.activeCarId) ?? cars[0]).id,
    wallet: { ...local.wallet, ...saved.wallet },
    alertSettings: { ...local.alertSettings, ...saved.alertSettings },
    favoriteStationIds: saved.favoriteStationIds ?? local.favoriteStationIds,
  };
}

/**
 * A fill-up that has not reached the server is marked in its id. The rest of the id is the one it
 * will have there, so sending it twice cannot store it twice.
 */
const UNSENT = 'fill-';

export const newFillUpId = () => `${UNSENT}${crypto.randomUUID()}`;
export const isUnsentFillUp = (log: Pick<FillUpLog, 'id'>) => log.id.startsWith(UNSENT);
export const sentFillUpId = (unsentId: string) => unsentId.slice(UNSENT.length);

/** Older versions marked them with a time instead ("fill-1766570000000"). */
export function renewOldFillUpIds(logs: FillUpLog[]): FillUpLog[] {
  return logs.map((log) => (/^fill-\d+$/.test(log.id) ? { ...log, id: newFillUpId() } : log));
}

/** The account's list plus what this device still has to send. */
export function joinFillUps(local: FillUpLog[], fromServer: FillUpLog[]): FillUpLog[] {
  const arrived = new Set(fromServer.map((log) => log.id));
  const waiting = local.filter((log) => isUnsentFillUp(log) && !arrived.has(sentFillUpId(log.id)));
  return [...waiting, ...fromServer].sort((a, b) => Date.parse(b.loggedAt) - Date.parse(a.loggedAt));
}

export const MAX_FAVORITES = 30;

/** The favourites after tapping the star, or 'full' when there is no room for one more. */
export function toggleFavorite(ids: string[], stationId: string): string[] | 'full' {
  if (ids.includes(stationId)) return ids.filter((id) => id !== stationId);
  return ids.length >= MAX_FAVORITES ? 'full' : [stationId, ...ids];
}
