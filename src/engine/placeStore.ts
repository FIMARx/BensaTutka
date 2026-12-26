import { isTab, readAddress, writeAddress, type AppPlace } from './appAddress';

/** The part of the browser's history that the store needs. */
export interface HistoryPort {
  href(): string;
  state(): unknown;
  push(state: unknown, url: string): void;
  replace(state: unknown, url: string): void;
  /** Browsers do this later and then call the listeners of `onPop`. */
  go(steps: number): void;
  onPop(listener: () => void): () => void;
}

export interface PlaceStore {
  getPlace(): AppPlace;
  subscribe(listener: () => void): () => void;
  go(next: Partial<AppPlace>): void;
  /** Gives a dialog its own step. Returns what to call when it was closed without Back. */
  openLayer(onBack: () => void): () => void;
}

/**
 * How deep a place lies. A deeper one adds a step to the browser's history, one of the same depth
 * replaces it, a higher one goes back to it. So Back closes the dialog, then the station, then the
 * page, and leaves the app only from the map.
 */
const STATION = 3;
const LAYER = 4;

/** A step back takes a few milliseconds. After this long it is not coming any more. */
const BACK_LIMIT_MS = 1000;

function levelOf({ tab, stationId }: AppPlace): number {
  if (stationId) return STATION;
  if (tab === 'map') return 0;
  return tab === 'route' || tab === 'ranks' || tab === 'me' ? 1 : 2;
}

const isSame = (a: AppPlace, b: AppPlace) =>
  a.tab === b.tab &&
  a.stationId === b.stationId &&
  (a.driverHandle ?? null) === (b.driverHandle ?? null) &&
  (a.townSlug ?? null) === (b.townSlug ?? null);

interface Step {
  /** The depth of every step up to this one */
  levels: number[];
  place: AppPlace;
}

/** The step the browser is on. Other scripts make steps without our data. */
function readStep(port: HistoryPort): Step {
  const saved = port.state() as Partial<Step> | null;
  if (Array.isArray(saved?.levels) && saved.levels.length > 0 && saved.place && isTab(saved.place.tab)) {
    return { levels: saved.levels, place: saved.place };
  }
  const { place } = readAddress(new URL(port.href()));
  return { levels: [levelOf(place)], place };
}

export function createPlaceStore(port: HistoryPort): PlaceStore {
  let { levels, place } = readStep(port);
  const listeners = new Set<() => void>();
  /** The open dialogs, the topmost last */
  const layers: Array<() => void> = [];
  /** Between go() and the browser's answer everything else waits, so that no step gets lost. */
  let isWaiting = false;
  let backTimer: ReturnType<typeof setTimeout> | undefined;
  let afterBack: (() => void) | null = null;
  const queue: Array<() => void> = [];

  // The address stays as it is: the sign-in library and the map still have to read it
  const { pathname, search, hash } = new URL(port.href());
  port.replace({ levels, place }, pathname + search + hash);

  const show = (next: AppPlace) => {
    const hasChanged = !isSame(next, place);
    place = next;
    if (hasChanged) listeners.forEach((listener) => listener());
  };
  const save = (how: 'push' | 'replace', nextLevels: number[], next: AppPlace) => {
    levels = nextLevels;
    port[how]({ levels, place: next }, writeAddress(next));
    show(next);
  };
  const run = (step: () => void) => {
    if (isWaiting) queue.push(step);
    else step();
  };
  const goBack = (steps: number, then: (() => void) | null) => {
    isWaiting = true;
    afterBack = then;
    backTimer = setTimeout(() => arriveAt({ levels: levels.slice(0, -steps), place }), BACK_LIMIT_MS);
    port.go(-steps);
  };

  const arriveAt = (step: Step) => {
    clearTimeout(backTimer);
    isWaiting = false;
    levels = step.levels;
    const openLayers = levels.filter((level) => level === LAYER).length;
    const closed = layers.splice(openLayers).reverse();
    const then = afterBack;
    afterBack = null;
    closed.forEach((onBack) => onBack());
    if (then) then();
    else show(step.place);
    while (!isWaiting && queue.length > 0) queue.shift()?.();
  };
  port.onPop(() => arriveAt(readStep(port)));

  const moveTo = (target: AppPlace) => {
    const top = levels.length - 1;
    if (isSame(target, place) && levels[top] !== LAYER) return;
    const level = levelOf(target);
    // The step to stand on: the last one that is not deeper than the target
    let base = top;
    while (base > 0 && levels[base] > level) base--;
    const arrive = () => {
      const last = levels[levels.length - 1];
      if (last < level) save('push', [...levels, level], target);
      else save('replace', [...levels.slice(0, -1), level], target);
    };
    if (base === top) arrive();
    else goBack(top - base, arrive);
  };

  return {
    getPlace: () => place,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    go: (next) =>
      run(() => {
        const merged = { ...place, ...next };
        if (merged.tab !== 'driver') delete merged.driverHandle;
        if (merged.tab !== 'town') delete merged.townSlug;
        moveTo(merged);
      }),
    openLayer(onBack) {
      let isClosed = false;
      const close = () => {
        isClosed = true;
        onBack();
      };
      run(() => {
        if (isClosed) return;
        layers.push(close);
        levels = [...levels, LAYER];
        port.push({ levels, place }, writeAddress(place));
      });
      return () =>
        run(() => {
          if (isClosed) return;
          isClosed = true;
          const index = layers.indexOf(close);
          if (index < 0) return;
          layers.splice(index, 1);
          goBack(1, null);
        });
    },
  };
}
