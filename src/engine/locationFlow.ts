export interface LocationFix {
  lat: number;
  lng: number;
  accuracyM: number;
}

export type LocationFailReason =
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'unanswered'
  | 'unsupported';

export type LocationPermissionState = 'granted' | 'prompt' | 'denied' | 'unknown';

/** Reads browser geolocation permission without triggering a prompt; safe on Safari 15.4. */
export async function queryLocationPermission(
  permissions?: Pick<Permissions, 'query'>
): Promise<LocationPermissionState> {
  if (!permissions?.query) return 'unknown';
  try {
    const status = await permissions.query({ name: 'geolocation' as PermissionName });
    if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
      return status.state;
    }
  } catch {
    // Older browsers (e.g. Safari 15.4) or restricted contexts reject geolocation permission queries
  }
  return 'unknown';
}

const PERMISSION_DENIED = 1;
const TIMEOUT = 3;

/**
 * Asks the browser for the position. Tries high-accuracy GPS first (5 s) and automatically falls
 * back to network/Wi-Fi fused location (`enableHighAccuracy: false`) on timeout or indoor
 * unavailability — without retrying if permission was denied.
 *
 * While a permission prompt stays unanswered the browser calls neither callback, so the app keeps
 * its own limit: `onGiveUp` runs once, on failure or after `giveUpMs`. A position that arrives
 * afterwards is still reported, with `late` set. Returns a function that stops all callbacks.
 */
export function startLocating(options: {
  geolocation: Pick<Geolocation, 'getCurrentPosition'> | undefined;
  giveUpMs: number;
  onPosition: (fix: LocationFix, late: boolean) => void;
  onGiveUp: (reason: LocationFailReason) => void;
}): () => void {
  let state: 'waiting' | 'given-up' | 'done' = 'waiting';
  const timer = setTimeout(() => giveUp('unanswered'), options.giveUpMs);

  function giveUp(reason: LocationFailReason) {
    if (state !== 'waiting') return;
    state = 'given-up';
    clearTimeout(timer);
    options.onGiveUp(reason);
  }

  function handleSuccess({ coords }: GeolocationPosition) {
    if (state === 'done') return;
    const late = state === 'given-up';
    state = 'done';
    clearTimeout(timer);
    options.onPosition(
      { lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy },
      late
    );
  }

  const geo = options.geolocation;
  if (geo) {
    geo.getCurrentPosition(
      handleSuccess,
      (err) => {
        if (state === 'done') return;
        if (err?.code === PERMISSION_DENIED) {
          giveUp('denied');
          return;
        }
        // Indoor GPS often times out or fails with POSITION_UNAVAILABLE; retry with fused network location.
        geo.getCurrentPosition(
          handleSuccess,
          (fallbackErr) => {
            if (state === 'done') return;
            const reason: LocationFailReason =
              fallbackErr?.code === PERMISSION_DENIED
                ? 'denied'
                : fallbackErr?.code === TIMEOUT
                ? 'timeout'
                : 'unavailable';
            giveUp(reason);
          },
          { enableHighAccuracy: false, timeout: 12_000, maximumAge: 300_000 }
        );
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60_000 }
    );
  } else {
    giveUp('unsupported');
  }

  return () => {
    state = 'done';
    clearTimeout(timer);
  };
}
