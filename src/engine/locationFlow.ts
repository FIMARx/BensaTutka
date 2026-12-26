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

export interface LocationErrorDetail {
  code: number;
  message: string;
}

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

function toFailReason(code: number | undefined): LocationFailReason {
  if (code === PERMISSION_DENIED) return 'denied';
  if (code === TIMEOUT) return 'timeout';
  return 'unavailable';
}

function toDetail(err: Partial<GeolocationPositionError> | undefined): LocationErrorDetail | undefined {
  if (!err || typeof err.code !== 'number') return undefined;
  return { code: err.code, message: typeof err.message === 'string' ? err.message.trim() : '' };
}

/**
 * Resilient 3-stage browser location flow designed for real Android, iOS, and desktop browsers:
 *
 * 1. Fused / network location first (`enableHighAccuracy: false`): resolves in ~200 ms indoors,
 *    works on Android 12+ Approximate-only permission, and works on desktop without GPS hardware.
 * 2. Hardware GPS fallback (`enableHighAccuracy: true`): runs if stage 1 fails (including when a
 *    Chromium fork without a network-location API key throws code 1 while permission is granted).
 * 3. Brief `watchPosition` rescue: wakes cold Android LocationManager instances that reject
 *    one-shot `getCurrentPosition` calls.
 *
 * Only short-circuits immediately when `permissionState === 'denied'` and stage 1 returns code 1.
 * A position arriving after `giveUpMs` is still delivered with `late = true`.
 */
export function startLocating(options: {
  geolocation:
    | (Pick<Geolocation, 'getCurrentPosition'> &
        Partial<Pick<Geolocation, 'watchPosition' | 'clearWatch'>>)
    | undefined;
  giveUpMs: number;
  permissionState?: LocationPermissionState;
  onPosition: (fix: LocationFix, late: boolean) => void;
  onGiveUp: (reason: LocationFailReason, detail?: LocationErrorDetail) => void;
}): () => void {
  let state: 'waiting' | 'given-up' | 'done' = 'waiting';
  let watchId: number | null = null;
  const timer = setTimeout(() => giveUp('unanswered'), options.giveUpMs);

  const geo = options.geolocation;

  function stopWatch() {
    if (watchId !== null && geo?.clearWatch) {
      geo.clearWatch(watchId);
      watchId = null;
    }
  }

  function giveUp(reason: LocationFailReason, detail?: LocationErrorDetail) {
    if (state !== 'waiting') return;
    state = 'given-up';
    clearTimeout(timer);
    options.onGiveUp(reason, detail);
  }

  function handleSuccess({ coords }: GeolocationPosition) {
    if (state === 'done') return;
    const late = state === 'given-up';
    state = 'done';
    clearTimeout(timer);
    stopWatch();
    options.onPosition(
      { lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy },
      late
    );
  }

  function tryWatchFallback(lastErr: Partial<GeolocationPositionError> | undefined) {
    if (state === 'done') return;
    if (!geo?.watchPosition || !geo?.clearWatch) {
      giveUp(toFailReason(lastErr?.code), toDetail(lastErr));
      return;
    }

    let watchTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      watchTimer = null;
      stopWatch();
      giveUp(toFailReason(lastErr?.code), toDetail(lastErr));
    }, 5000);

    watchId = geo.watchPosition(
      (pos) => {
        if (watchTimer !== null) {
          clearTimeout(watchTimer);
          watchTimer = null;
        }
        handleSuccess(pos);
      },
      (watchErr) => {
        if (state === 'done') return;
        if (watchTimer !== null) {
          clearTimeout(watchTimer);
          watchTimer = null;
        }
        stopWatch();
        giveUp(toFailReason(watchErr?.code ?? lastErr?.code), toDetail(watchErr ?? lastErr));
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 300_000 }
    );
  }

  if (geo) {
    // Stage 1: fast fused/network location (works with Android Approximate OR Precise)
    geo.getCurrentPosition(
      handleSuccess,
      (err1) => {
        if (state === 'done') return;
        // Only abort immediately when permission is confirmed denied in the browser
        if (err1?.code === PERMISSION_DENIED && options.permissionState === 'denied') {
          giveUp('denied', toDetail(err1));
          return;
        }
        // Stage 2: hardware GPS fallback (helps outdoors & Chromium forks lacking network API keys)
        geo.getCurrentPosition(
          handleSuccess,
          (err2) => {
            if (state === 'done') return;
            if (err2?.code === PERMISSION_DENIED && err1?.code === PERMISSION_DENIED) {
              // Both coarse and fine returned PERMISSION_DENIED — try watchPosition only if permission wasn't denied
              if (options.permissionState === 'granted') {
                tryWatchFallback(err2);
              } else {
                giveUp('denied', toDetail(err2));
              }
              return;
            }
            tryWatchFallback(err2);
          },
          { enableHighAccuracy: true, timeout: 7000, maximumAge: 60_000 }
        );
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300_000 }
    );
  } else {
    giveUp('unsupported');
  }

  return () => {
    state = 'done';
    clearTimeout(timer);
    stopWatch();
  };
}
