import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startLocating } from './locationFlow';

describe('startLocating', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    let succeed: PositionCallback = () => undefined;
    let fail: PositionErrorCallback = () => undefined;
    const onPosition = vi.fn();
    const onGiveUp = vi.fn();
    const cancel = startLocating({
      geolocation: {
        getCurrentPosition: (ok, bad) => {
          succeed = ok;
          fail = bad ?? fail;
        },
      },
      giveUpMs: 8000,
      onPosition,
      onGiveUp,
    });
    const fix = () =>
      succeed({ coords: { latitude: 60.17, longitude: 24.94, accuracy: 25 } } as GeolocationPosition);
    return { onPosition, onGiveUp, cancel, fix, fail: () => fail({} as GeolocationPositionError) };
  };

  it('reports a position found in time', () => {
    const t = setup();
    t.fix();
    vi.advanceTimersByTime(60_000);
    expect(t.onPosition).toHaveBeenCalledExactlyOnceWith({ lat: 60.17, lng: 24.94, accuracyM: 25 }, false);
    expect(t.onGiveUp).not.toHaveBeenCalled();
  });

  it('gives up when the permission question is never answered', () => {
    const t = setup();
    vi.advanceTimersByTime(7999);
    expect(t.onGiveUp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(t.onGiveUp).toHaveBeenCalledTimes(1);
  });

  it('still reports a position that arrives later, marked as late', () => {
    const t = setup();
    vi.advanceTimersByTime(8000);
    t.fix();
    expect(t.onPosition).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ lat: 60.17 }), true);
  });

  it('gives up once when permission is refused', () => {
    const t = setup();
    t.fail();
    vi.advanceTimersByTime(60_000);
    expect(t.onGiveUp).toHaveBeenCalledTimes(1);
  });

  it('gives up at once in a browser without location support', () => {
    const onGiveUp = vi.fn();
    startLocating({ geolocation: undefined, giveUpMs: 8000, onPosition: vi.fn(), onGiveUp });
    expect(onGiveUp).toHaveBeenCalledTimes(1);
  });

  it('stays silent after being cancelled', () => {
    const t = setup();
    t.cancel();
    t.fix();
    t.fail();
    vi.advanceTimersByTime(60_000);
    expect(t.onPosition).not.toHaveBeenCalled();
    expect(t.onGiveUp).not.toHaveBeenCalled();
  });
});
