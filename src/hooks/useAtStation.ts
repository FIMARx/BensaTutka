import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AT_STATION_GRACE_MS,
  atStation,
  type AtStationPosition,
  type AtStationResult,
  type LastStop,
} from '../engine/atStation';
import type { GpsFix } from '../engine/priceReport';

export interface StationCoord {
  id: string;
  lat: number;
  lng: number;
  isOsmLive?: boolean;
}

function speedToKmh(speedMs: number | null | undefined): number | null {
  return typeof speedMs === 'number' && Number.isFinite(speedMs) && speedMs >= 0
    ? speedMs * 3.6
    : null;
}

/**
 * Quietly watches the phone's position only after the app already has a GPS fix (so it never
 * triggers a new permission prompt). Stops watching while the tab is hidden to save battery, and
 * keeps `lastStop` in memory only.
 */
export function useAtStation(
  gpsFix: GpsFix | null,
  stations: ReadonlyArray<StationCoord>
): AtStationResult | null {
  const [result, setResult] = useState<AtStationResult | null>(null);
  const lastStopRef = useRef<LastStop | null>(null);
  const latestPosRef = useRef<{ position: AtStationPosition; speedKmh: number | null } | null>(null);
  const stationsRef = useRef(stations);
  stationsRef.current = stations;

  const evaluate = useCallback(
    (position: AtStationPosition | null, speedKmh: number | null, now = Date.now()) => {
      const standing = atStation({
        position,
        speedKmh,
        stations: stationsRef.current,
        lastStop: null,
        now,
      });
      if (standing) {
        lastStopRef.current = { stationId: standing.stationId, at: standing.stoppedAt };
      }
      const next =
        standing ??
        atStation({
          position: null,
          speedKmh: null,
          stations: stationsRef.current,
          lastStop: lastStopRef.current,
          now,
        });
      setResult((prev) =>
        prev?.stationId === next?.stationId && prev?.stoppedAt === next?.stoppedAt ? prev : next
      );
    },
    []
  );

  // Evaluate immediately when an initial/refreshed gpsFix arrives or the station list finishes loading
  useEffect(() => {
    if (!gpsFix) return;
    const pos: AtStationPosition = {
      lat: gpsFix.lat,
      lng: gpsFix.lng,
      at: gpsFix.at,
      accuracyM: gpsFix.accuracyM,
    };
    const latest = latestPosRef.current;
    const current =
      !latest || pos.at >= latest.position.at ? { position: pos, speedKmh: null } : latest;
    latestPosRef.current = current;
    evaluate(current.position, current.speedKmh);
  }, [gpsFix, stations, evaluate]);

  // Watch position while visible, only once the app already has a GPS fix
  const hasGps = gpsFix !== null;
  useEffect(() => {
    if (!hasGps || typeof navigator === 'undefined' || !navigator.geolocation?.watchPosition) {
      return;
    }

    let watchId: number | null = null;

    const stopWatch = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    const startWatch = () => {
      if (watchId !== null || document.visibilityState !== 'visible') return;
      watchId = navigator.geolocation.watchPosition(
        ({ coords }) => {
          const position: AtStationPosition = {
            lat: coords.latitude,
            lng: coords.longitude,
            at: Date.now(),
            accuracyM: Number.isFinite(coords.accuracy) ? coords.accuracy : undefined,
          };
          const speedKmh = speedToKmh(coords.speed);
          latestPosRef.current = { position, speedKmh };
          evaluate(position, speedKmh);
        },
        () => {
          // Quietly ignore transient GPS errors; lastStop continues for its grace window
        },
        { enableHighAccuracy: true, maximumAge: 15_000, timeout: 15_000 }
      );
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const latest = latestPosRef.current;
        evaluate(latest?.position ?? null, latest?.speedKmh ?? null);
        startWatch();
      } else {
        stopWatch();
      }
    };

    startWatch();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopWatch();
    };
  }, [hasGps, evaluate]);

  // Expire the remembered lastStop after 30 minutes even if no new GPS fix arrives
  useEffect(() => {
    if (!result) return;
    const remainingMs = AT_STATION_GRACE_MS - (Date.now() - result.stoppedAt) + 50;
    const timer = window.setTimeout(() => {
      const latest = latestPosRef.current;
      evaluate(latest?.position ?? null, latest?.speedKmh ?? null);
    }, Math.max(0, remainingMs));
    return () => window.clearTimeout(timer);
  }, [result, evaluate]);

  return result;
}
