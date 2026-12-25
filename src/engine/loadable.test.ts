import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLoadable } from './loadable';

const online = async () => true;
const offline = async () => false;

describe('createLoadable', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('asks once, however many wait for it, and keeps what it got', async () => {
    const ask = vi.fn(async () => 'page');
    const page = createLoadable(ask, online);
    expect(page.state()).toEqual({ value: null, problem: null });
    expect(await Promise.all([page.load(), page.load()])).toEqual(['page', 'page']);
    await page.load();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(page.state()).toEqual({ value: 'page', problem: null });
  });

  it('says that the app was updated when the server answers but the file is gone', async () => {
    const page = createLoadable(() => Promise.reject(new TypeError('gone')), online);
    expect(await page.load()).toBeNull();
    expect(page.state().problem).toBe('updated');
  });

  it('says that there is no connection when the server does not answer either', async () => {
    const page = createLoadable(() => Promise.reject(new TypeError('failed')), offline);
    await page.load();
    expect(page.state().problem).toBe('offline');
  });

  it('can be tried again after a failure', async () => {
    const ask = vi.fn(async () => 'page').mockRejectedValueOnce(new TypeError('failed'));
    const page = createLoadable(ask, offline);
    await page.load();
    const again = page.load();
    expect(page.state().problem).toBeNull();
    expect(await again).toBe('page');
  });

  it('gives up on a file that hangs, but still takes it when it comes', async () => {
    let arrive = (_: string) => {};
    const page = createLoadable(() => new Promise<string>((r) => (arrive = r)), online);
    void page.load();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(page.state().problem).toBe('offline');
    arrive('late');
    await vi.advanceTimersByTimeAsync(0);
    expect(page.state()).toEqual({ value: 'late', problem: null });
  });

  it('tells the ones who listen, until they stop', async () => {
    const page = createLoadable(async () => 'page', online);
    const heard = vi.fn();
    const stop = page.subscribe(heard);
    await page.load();
    expect(heard).toHaveBeenCalled();
    stop();
    heard.mockClear();
    await page.load();
    expect(heard).not.toHaveBeenCalled();
  });
});
