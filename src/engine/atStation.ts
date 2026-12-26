import { haversineKm } from './fuelMath';

export const AT_STATION_RADIUS_KM = 0.15;
export const AT_STATION_MAX_SPEED_KMH = 15;
export const AT_STATION_MAX_ACCURACY_M = 150;
export const AT_STATION_FIX_MAX_AGE_MS = 2 * 60_000;
export const AT_STATION_GRACE_MS = 30 * 60_000;

export interface LastStop {
  stationId: string;
  at: number; // ms
}

export interface AtStationPosition {
  lat: number;
  lng: number;
  at: number;
  accuracyM?: number;
}

export interface AtStationResult {
  stationId: string;
  stoppedAt: number;
}

/**
 * Quietly decides whether the driver is standing at a known station right now, or left one
 * recently enough (up to 30 minutes) that a check still counts as being at the station.
 */
export function atStation(input: {
  position: AtStationPosition | null;
  speedKmh: number | null;
  stations: ReadonlyArray<{ id: string; lat: number; lng: number; isOsmLive?: boolean }>;
  lastStop: LastStop | null;
  now: number;
}): AtStationResult | null {
  const { position, speedKmh, stations, lastStop, now } = input;

  const positionValid =
    position !== null &&
    now - position.at <= AT_STATION_FIX_MAX_AGE_MS &&
    (position.accuracyM === undefined || position.accuracyM <= AT_STATION_MAX_ACCURACY_M);

  const isStanding =
    speedKmh === null || (Number.isFinite(speedKmh) && speedKmh < AT_STATION_MAX_SPEED_KMH);

  if (positionValid && isStanding) {
    let nearestId: string | null = null;
    let nearestKm = AT_STATION_RADIUS_KM;

    for (const station of stations) {
      if (station.isOsmLive) continue;
      const distKm = haversineKm(position.lat, position.lng, station.lat, station.lng);
      if (distKm <= nearestKm) {
        nearestKm = distKm;
        nearestId = station.id;
      }
    }

    if (nearestId !== null) {
      return { stationId: nearestId, stoppedAt: position.at };
    }
  }

  if (lastStop !== null && now - lastStop.at <= AT_STATION_GRACE_MS) {
    return { stationId: lastStop.stationId, stoppedAt: lastStop.at };
  }

  return null;
}
