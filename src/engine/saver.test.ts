import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSaver } from './saver';

describe('createSaver', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('waits for a pause and then saves only the latest value', async () => {
    const save = vi.fn(async (_value: string) => {});
    const saver = createSaver<string>({ save, onSaved: vi.fn() });
    saver.queue('a');
    await vi.advanceTimersByTimeAsync(500);
    saver.queue('b');
    await vi.advanceTimersByTimeAsync(799);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save.mock.calls).toEqual([['b']]);
  });

  it('saves one at a time, so an older value cannot land on top of a newer one', async () => {
    const finish: Array<() => void> = [];
    const save = vi.fn((_value: string) => new Promise<void>((done) => finish.push(done)));
    const onSaved = vi.fn();
    const saver = createSaver<string>({ save, onSaved });
    saver.queue('old');
    await vi.advanceTimersByTimeAsync(800);
    saver.queue('new');
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
    finish[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(save.mock.calls).toEqual([['old'], ['new']]);
    expect(onSaved).not.toHaveBeenCalled();
    finish[1]();
    await vi.advanceTimersByTimeAsync(0);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('keeps a value that could not be saved and tries again after half a minute', async () => {
    const save = vi.fn(async (_value: string) => {}).mockRejectedValueOnce(new Error('offline'));
    const onSaved = vi.fn();
    const saver = createSaver<string>({ save, onSaved });
    saver.queue('a');
    await vi.advanceTimersByTimeAsync(800);
    expect(onSaved).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('can save at once and tells whether everything got through', async () => {
    const save = vi.fn(async (_value: string) => {}).mockRejectedValueOnce(new Error('offline'));
    const saver = createSaver<string>({ save, onSaved: vi.fn() });
    expect(await saver.flush()).toBe(true);
    expect(save).not.toHaveBeenCalled();
    saver.queue('a');
    expect(await saver.flush()).toBe(false);
    expect(await saver.flush()).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('does nothing after it was stopped', async () => {
    const save = vi.fn(async (_value: string) => {});
    const saver = createSaver<string>({ save, onSaved: vi.fn() });
    saver.queue('a');
    saver.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save).not.toHaveBeenCalled();
  });
});
