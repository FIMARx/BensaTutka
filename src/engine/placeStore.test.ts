import { describe, expect, it, vi } from 'vitest';
import { createPlaceStore, type HistoryPort } from './placeStore';

type Entry = { url: string; state: unknown };

/** Like a browser: go() answers later, and only then is the page told. */
function fakeHistory(url: string, state: unknown = null, below: Entry[] = []) {
  const entries: Entry[] = [...below, { url, state }];
  let index = entries.length - 1;
  let hasLeft = false;
  const listeners: Array<() => void> = [];
  const pop = () => listeners.forEach((l) => l());
  const port: HistoryPort = {
    href: () => new URL(entries[index].url, 'https://bensatutka.fi').href,
    state: () => entries[index].state,
    push(next, to) {
      entries.splice(index + 1);
      entries.push({ url: to, state: next });
      index++;
    },
    replace(next, to) {
      entries[index] = { url: to, state: next };
    },
    go(steps) {
      setTimeout(() => {
        if (index + steps < 0) hasLeft = true;
        else {
          index += steps;
          pop();
        }
      }, 1);
    },
    onPop(listener) {
      listeners.push(listener);
      return () => {};
    },
  };
  const settled = () => new Promise((resolve) => setTimeout(resolve, 15));
  return {
    port,
    path: () => entries[index].url,
    size: () => entries.length,
    hasLeft: () => hasLeft,
    settled,
    async back() {
      port.go(-1);
      await settled();
    },
    /** A step made by someone else, like the sign-in library clearing its part of the address. */
    foreign(to: string) {
      port.push(null, to);
      pop();
    },
  };
}

function start(url = '/', state?: unknown, below?: Entry[]) {
  const history = fakeHistory(url, state, below);
  return { history, store: createPlaceStore(history.port) };
}

describe('placeStore', () => {
  it('opens a station as its own step, and Back closes it', async () => {
    const { history, store } = start();
    store.go({ stationId: 'a' });
    expect(history.path()).toBe('/asema/a');
    await history.back();
    expect(store.getPlace()).toEqual({ tab: 'map', stationId: null });
    expect(history.size()).toBe(2);
  });

  it('replaces one station by the next', async () => {
    const { history, store } = start();
    store.go({ stationId: 'a' });
    store.go({ stationId: 'b' });
    expect(history.path()).toBe('/asema/b');
    await history.back();
    expect(history.path()).toBe('/');
  });

  it('returns from any page to the map with one Back', async () => {
    const { history, store } = start();
    store.go({ tab: 'route' });
    store.go({ tab: 'ranks' });
    expect(history.path()).toBe('/liiga');
    await history.back();
    expect(history.path()).toBe('/');
  });

  it('returns from the pages behind "Me" to "Me"', async () => {
    const { history, store } = start();
    store.go({ tab: 'me' });
    store.go({ tab: 'garage' });
    store.go({ tab: 'settings' });
    await history.back();
    expect(history.path()).toBe('/mina');
    await history.back();
    expect(history.path()).toBe('/');
  });

  it('closes a station opened from a link without leaving the app', async () => {
    const { history, store } = start('/asema/a');
    store.go({ stationId: null });
    await history.settled();
    expect(history.path()).toBe('/');
    expect(history.hasLeft()).toBe(false);
  });

  it('Back closes only the dialog over a station', async () => {
    const { history, store } = start();
    store.go({ stationId: 'a' });
    const onBack = vi.fn();
    store.openLayer(onBack);
    await history.back();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(store.getPlace().stationId).toBe('a');
  });

  it('closing a dialog by its button uses up its step', async () => {
    const { history, store } = start();
    store.go({ stationId: 'a' });
    const onBack = vi.fn();
    const close = store.openLayer(onBack);
    close();
    await history.settled();
    expect(onBack).not.toHaveBeenCalled();
    await history.back();
    expect(store.getPlace().stationId).toBeNull();
  });

  it('a dialog that opens while another closes keeps its own step', async () => {
    const { history, store } = start();
    const [first, second] = [vi.fn(), vi.fn()];
    const close = store.openLayer(first);
    close();
    store.openLayer(second);
    await history.settled();
    await history.back();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(history.hasLeft()).toBe(false);
  });

  it('closes an open dialog when the driver goes somewhere else', async () => {
    const { history, store } = start();
    const onBack = vi.fn();
    store.openLayer(onBack);
    store.go({ stationId: 'a' });
    await history.settled();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(history.path()).toBe('/asema/a');
    await history.back();
    expect(history.path()).toBe('/');
  });

  it('ignores a step that stays in the same place', () => {
    const { history, store } = start();
    const listener = vi.fn();
    store.subscribe(listener);
    store.go({ tab: 'map' });
    expect(listener).not.toHaveBeenCalled();
    expect(history.size()).toBe(1);
  });

  it('keeps the order of quick taps', async () => {
    const { history, store } = start();
    store.go({ tab: 'garage' });
    store.go({ tab: 'map' });
    store.go({ tab: 'route' });
    store.go({ tab: 'map', stationId: 'a' });
    await history.settled();
    expect(history.path()).toBe('/asema/a');
    await history.back();
    expect(history.path()).toBe('/reitti');
  });

  it('treats the step of a dialog after a reload as the page below it', async () => {
    const station = { tab: 'map', stationId: 'a' };
    const { history, store } = start('/asema/a', { levels: [0, 3, 4], place: station }, [
      { url: '/', state: { levels: [0], place: { tab: 'map', stationId: null } } },
      { url: '/asema/a', state: { levels: [0, 3], place: station } },
    ]);
    expect(store.getPlace()).toEqual(station);
    store.go({ stationId: null });
    await history.settled();
    expect(history.path()).toBe('/');
  });

  it('leaves the address alone at the start: a sign-in link and ?map=simple are read later', () => {
    expect(start('/?map=simple').history.path()).toBe('/?map=simple');
    expect(start('/#access_token=abc').history.path()).toBe('/#access_token=abc');
  });

  it('goes on when the browser does not answer', () => {
    vi.useFakeTimers();
    const { history, store } = start();
    store.go({ stationId: 'a' });
    history.port.go = () => {};
    store.go({ stationId: null });
    store.go({ tab: 'route' });
    vi.advanceTimersByTime(2000);
    vi.useRealTimers();
    expect(store.getPlace()).toEqual({ tab: 'route', stationId: null });
    expect(history.path()).toBe('/reitti');
  });

  it('survives a step that the sign-in library makes, and unknown saved data', () => {
    const { history, store } = start('/#access_token=abc');
    history.foreign('/#');
    expect(store.getPlace()).toEqual({ tab: 'map', stationId: null });
    store.go({ tab: 'route' });
    expect(history.path()).toBe('/reitti');
    expect(start('/liiga', { levels: 'x' }).store.getPlace().tab).toBe('ranks');
  });
});
