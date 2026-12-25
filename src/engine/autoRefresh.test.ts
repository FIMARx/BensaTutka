import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutoRefresh } from './autoRefresh';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const SECOND = 1000;

describe('createAutoRefresh', () => {
  it('tries again after 15 s, 30 s and then every 60 s while loading fails', async () => {
    const at: number[] = [];
    const start = Date.now();
    const statuses: string[] = [];
    const r = createAutoRefresh({
      load: async () => {
        at.push((Date.now() - start) / SECOND);
        throw new Error('down');
      },
      onStatus: (s) => statuses.push(s),
    });
    await r.refresh();
    await vi.advanceTimersByTimeAsync(170 * SECOND);
    expect(at).toEqual([0, 15, 45, 105, 165]);
    expect(new Set(statuses)).toEqual(new Set(['offline']));
    r.stop();
  });

  it('stops retrying after a success and starts from 15 s at the next failure', async () => {
    let down = true;
    const load = vi.fn(async () => {
      if (down) throw new Error('down');
    });
    const onStatus = vi.fn();
    const r = createAutoRefresh({ load, onStatus });
    await r.refresh();
    down = false;
    await vi.advanceTimersByTimeAsync(15 * SECOND);
    expect(onStatus).toHaveBeenLastCalledWith('connected');
    await vi.advanceTimersByTimeAsync(600 * SECOND);
    expect(load).toHaveBeenCalledTimes(2);

    down = true;
    await r.refresh();
    await vi.advanceTimersByTimeAsync(15 * SECOND);
    expect(load).toHaveBeenCalledTimes(4);
    r.stop();
  });

  it('says it is offline when loading takes over 6 s, and takes that back when it still succeeds', async () => {
    const statuses: string[] = [];
    const r = createAutoRefresh({
      load: () => new Promise((resolve) => setTimeout(resolve, 20 * SECOND)),
      onStatus: (s) => statuses.push(s),
    });
    void r.refresh();
    await vi.advanceTimersByTimeAsync(5 * SECOND);
    expect(statuses).toEqual([]);
    await vi.advanceTimersByTimeAsync(2 * SECOND);
    expect(statuses).toEqual(['offline']);
    await vi.advanceTimersByTimeAsync(20 * SECOND);
    expect(statuses).toEqual(['offline', 'connected']);

    // Not after it was stopped
    void r.refresh();
    r.stop();
    await vi.advanceTimersByTimeAsync(60 * SECOND);
    expect(statuses).toEqual(['offline', 'connected']);
  });

  it('refreshes when the page wakes up, but only if the data is over 2 minutes old or missing', async () => {
    const load = vi.fn(async () => {});
    const r = createAutoRefresh({ load, onStatus: vi.fn() });
    await r.refresh();
    await vi.advanceTimersByTimeAsync(119 * SECOND);
    r.wake();
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * SECOND);
    r.wake();
    expect(load).toHaveBeenCalledTimes(2);

    const failing = vi.fn(async () => {
      throw new Error('down');
    });
    const r2 = createAutoRefresh({ load: failing, onStatus: vi.fn() });
    await r2.refresh();
    r2.wake();
    expect(failing).toHaveBeenCalledTimes(2);
    r2.stop();
  });

  it('answers a refresh during a load with one more load afterwards, never with two at once', async () => {
    let finish = () => {};
    const load = vi.fn(() => new Promise<void>((done) => (finish = done)));
    const r = createAutoRefresh({ load, onStatus: vi.fn() });
    void r.refresh();
    r.wake();
    const second = r.refresh();
    const third = r.refresh();
    expect(load).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    finish();
    await Promise.all([second, third]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('says nothing and does nothing after stop', async () => {
    const onStatus = vi.fn();
    const load = vi.fn(async () => {
      throw new Error('down');
    });
    const r = createAutoRefresh({ load, onStatus });
    const running = r.refresh();
    r.stop();
    await running;
    await vi.advanceTimersByTimeAsync(300 * SECOND);
    expect(onStatus).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
