import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  queryLocationPermission,
  startLocating,
  type LocationPermissionState,
} from './locationFlow';

interface PendingCall {
  ok: PositionCallback;
  bad: PositionErrorCallback;
  opts?: PositionOptions;
}

describe('startLocating', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = (
    giveUpMs = 15_000,
    permissionState?: LocationPermissionState,
    withWatch = false
  ) => {
    const calls: PendingCall[] = [];
    const watchCalls: PendingCall[] = [];
    const clearWatch = vi.fn();
    const onPosition = vi.fn();
    const onGiveUp = vi.fn();
    const cancel = startLocating({
      geolocation: {
        getCurrentPosition: (ok, bad, opts) => {
          calls.push({ ok, bad: bad ?? (() => undefined), opts });
        },
        ...(withWatch
          ? {
              watchPosition: (ok, bad, opts) => {
                watchCalls.push({ ok, bad: bad ?? (() => undefined), opts });
                return watchCalls.length;
              },
              clearWatch,
            }
          : {}),
      },
      giveUpMs,
      permissionState,
      onPosition,
      onGiveUp,
    });
    const fix = (index = calls.length - 1, accuracy = 25) =>
      calls[index].ok({
        coords: { latitude: 60.17, longitude: 24.94, accuracy },
      } as GeolocationPosition);
    const fail = (code: number, index = calls.length - 1, message = '') =>
      calls[index].bad({ code, message } as GeolocationPositionError);
    return { calls, watchCalls, clearWatch, onPosition, onGiveUp, cancel, fix, fail };
  };

  it('starts with fast fused/network location (enableHighAccuracy: false) and reports fix', () => {
    const t = setup();
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0].opts?.enableHighAccuracy).toBe(false);
    t.fix(0, 40);
    vi.advanceTimersByTime(60_000);
    expect(t.onPosition).toHaveBeenCalledExactlyOnceWith(
      { lat: 60.17, lng: 24.94, accuracyM: 40 },
      false
    );
    expect(t.onGiveUp).not.toHaveBeenCalled();
  });

  it('falls back to hardware GPS (enableHighAccuracy: true) when stage 1 fails', () => {
    const t = setup(18_000);
    expect(t.calls[0].opts?.enableHighAccuracy).toBe(false);
    t.fail(3, 0, 'Timeout');
    expect(t.onGiveUp).not.toHaveBeenCalled();
    expect(t.calls).toHaveLength(2);
    expect(t.calls[1].opts?.enableHighAccuracy).toBe(true);

    t.fix(1, 15);
    vi.advanceTimersByTime(60_000);
    expect(t.onPosition).toHaveBeenCalledExactlyOnceWith(
      { lat: 60.17, lng: 24.94, accuracyM: 15 },
      false
    );
    expect(t.onGiveUp).not.toHaveBeenCalled();
  });

  it('retries hardware GPS even if stage 1 returned code 1 when permission is granted (Kiwi/Android quirk)', () => {
    const t = setup(18_000, 'granted');
    t.fail(1, 0, 'Network location unavailable');
    expect(t.calls).toHaveLength(2);
    expect(t.calls[1].opts?.enableHighAccuracy).toBe(true);
    t.fix(1, 12);
    expect(t.onPosition).toHaveBeenCalledExactlyOnceWith(
      { lat: 60.17, lng: 24.94, accuracyM: 12 },
      false
    );
  });

  it('gives up immediately without retrying when permissionState is already denied', () => {
    const t = setup(18_000, 'denied');
    t.fail(1, 0, 'User denied Geolocation');
    vi.advanceTimersByTime(60_000);
    expect(t.calls).toHaveLength(1);
    expect(t.onGiveUp).toHaveBeenCalledExactlyOnceWith('denied', {
      code: 1,
      message: 'User denied Geolocation',
    });
  });

  it('uses watchPosition rescue if both one-shot calls fail on cold Android GPS', () => {
    const t = setup(18_000, 'granted', true);
    t.fail(2, 0);
    t.fail(3, 1);
    expect(t.watchCalls).toHaveLength(1);
    expect(t.onGiveUp).not.toHaveBeenCalled();

    t.watchCalls[0].ok({
      coords: { latitude: 60.2, longitude: 24.65, accuracy: 30 },
    } as GeolocationPosition);
    expect(t.clearWatch).toHaveBeenCalledWith(1);
    expect(t.onPosition).toHaveBeenCalledExactlyOnceWith(
      { lat: 60.2, lng: 24.65, accuracyM: 30 },
      false
    );
  });

  it('gives up with unanswered when the permission question is never answered', () => {
    const t = setup(8000);
    vi.advanceTimersByTime(7999);
    expect(t.onGiveUp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(t.onGiveUp).toHaveBeenCalledExactlyOnceWith('unanswered', undefined);
  });

  it('still reports a position that arrives late (including via fallback), marked as late', () => {
    const t = setup(8000);
    vi.advanceTimersByTime(8000);
    expect(t.onGiveUp).toHaveBeenCalledTimes(1);
    t.fail(3, 0);
    expect(t.calls).toHaveLength(2);
    t.fix(1, 50);
    expect(t.onPosition).toHaveBeenCalledExactlyOnceWith(
      { lat: 60.17, lng: 24.94, accuracyM: 50 },
      true
    );
  });

  it('gives up at once with unsupported in a browser without location support', () => {
    const onGiveUp = vi.fn();
    startLocating({ geolocation: undefined, giveUpMs: 8000, onPosition: vi.fn(), onGiveUp });
    expect(onGiveUp).toHaveBeenCalledExactlyOnceWith('unsupported', undefined);
  });

  it('stays silent after being cancelled, even across fallback', () => {
    const t = setup(15_000, 'granted', true);
    t.cancel();
    t.fail(3, 0);
    expect(t.calls).toHaveLength(1);
    t.fix(0);
    expect(t.onPosition).not.toHaveBeenCalled();
    expect(t.onGiveUp).not.toHaveBeenCalled();
  });
});

describe('queryLocationPermission', () => {
  it('returns granted, prompt, or denied when the Permissions API answers', async () => {
    for (const state of ['granted', 'prompt', 'denied'] as const) {
      const permissions = {
        query: vi.fn(async () => ({ state }) as PermissionStatus),
      };
      expect(await queryLocationPermission(permissions)).toBe(state);
    }
  });

  it('returns unknown when the Permissions API is missing or throws', async () => {
    expect(await queryLocationPermission(undefined)).toBe('unknown');
    const broken = {
      query: vi.fn(async () => {
        throw new Error('unsupported');
      }),
    };
    expect(await queryLocationPermission(broken)).toBe('unknown');
  });
});
