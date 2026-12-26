import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryLocationPermission, startLocating } from './locationFlow';

interface PendingCall {
  ok: PositionCallback;
  bad: PositionErrorCallback;
  opts?: PositionOptions;
}

describe('startLocating', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = (giveUpMs = 8000) => {
    const calls: PendingCall[] = [];
    const onPosition = vi.fn();
    const onGiveUp = vi.fn();
    const cancel = startLocating({
      geolocation: {
        getCurrentPosition: (ok, bad, opts) => {
          calls.push({ ok, bad: bad ?? (() => undefined), opts });
        },
      },
      giveUpMs,
      onPosition,
      onGiveUp,
    });
    const fix = (index = calls.length - 1, accuracy = 25) =>
      calls[index].ok({
        coords: { latitude: 60.17, longitude: 24.94, accuracy },
      } as GeolocationPosition);
    const fail = (code: number, index = calls.length - 1) =>
      calls[index].bad({ code } as GeolocationPositionError);
    return { calls, onPosition, onGiveUp, cancel, fix, fail };
  };

  it('reports a high-accuracy position found in time', () => {
    const t = setup();
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0].opts?.enableHighAccuracy).toBe(true);
    t.fix(0);
    vi.advanceTimersByTime(60_000);
    expect(t.onPosition).toHaveBeenCalledExactlyOnceWith(
      { lat: 60.17, lng: 24.94, accuracyM: 25 },
      false
    );
    expect(t.onGiveUp).not.toHaveBeenCalled();
  });

  it('falls back to network/fused location when high-accuracy times out or is unavailable indoors', () => {
    const t = setup(18_000);
    expect(t.calls[0].opts?.enableHighAccuracy).toBe(true);
    // TIMEOUT (code 3) on satellite GPS indoors
    t.fail(3, 0);
    expect(t.onGiveUp).not.toHaveBeenCalled();
    expect(t.calls).toHaveLength(2);
    expect(t.calls[1].opts?.enableHighAccuracy).toBe(false);

    t.fix(1, 65);
    vi.advanceTimersByTime(60_000);
    expect(t.onPosition).toHaveBeenCalledExactlyOnceWith(
      { lat: 60.17, lng: 24.94, accuracyM: 65 },
      false
    );
    expect(t.onGiveUp).not.toHaveBeenCalled();
  });

  it('also falls back on POSITION_UNAVAILABLE (code 2) and gives up only if fallback fails too', () => {
    const t = setup(18_000);
    t.fail(2, 0);
    expect(t.calls).toHaveLength(2);
    expect(t.calls[1].opts?.enableHighAccuracy).toBe(false);
    expect(t.onGiveUp).not.toHaveBeenCalled();

    t.fail(2, 1);
    vi.advanceTimersByTime(60_000);
    expect(t.onGiveUp).toHaveBeenCalledExactlyOnceWith('unavailable');
  });

  it('gives up immediately without retrying when permission is denied (code 1)', () => {
    const t = setup();
    t.fail(1, 0);
    vi.advanceTimersByTime(60_000);
    expect(t.calls).toHaveLength(1);
    expect(t.onGiveUp).toHaveBeenCalledExactlyOnceWith('denied');
  });

  it('gives up with unanswered when the permission question is never answered', () => {
    const t = setup(8000);
    vi.advanceTimersByTime(7999);
    expect(t.onGiveUp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(t.onGiveUp).toHaveBeenCalledExactlyOnceWith('unanswered');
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
    expect(onGiveUp).toHaveBeenCalledExactlyOnceWith('unsupported');
  });

  it('stays silent after being cancelled, even across fallback', () => {
    const t = setup();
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
