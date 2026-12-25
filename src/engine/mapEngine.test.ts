import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chooseMap,
  createBasemapWatchdog,
  createGapWatch,
  createMoveQueue,
  rasterTilesInView,
  supportsWebGL2,
  toRasterZoom,
} from './mapEngine';

describe('supportsWebGL2', () => {
  it('is true when the browser hands out a webgl2 context', () => {
    expect(supportsWebGL2(() => ({ getContext: (id) => (id === 'webgl2' ? {} : null) }))).toBe(true);
  });

  it('is false when only WebGL 1 exists, because MapLibre 6 needs WebGL 2', () => {
    expect(supportsWebGL2(() => ({ getContext: (id) => (id === 'webgl' ? {} : null) }))).toBe(false);
  });

  it('is false when a hardened browser throws', () => {
    expect(
      supportsWebGL2(() => ({
        getContext: () => {
          throw new Error('blocked');
        },
      }))
    ).toBe(false);
  });
});

describe('chooseMap', () => {
  // An iPhone tells nothing about its connection and memory
  const iphone = { webgl2: true, importMaps: true, choice: null, saveData: false };

  it('gives the detailed map to a phone that says nothing against it', () => {
    expect(chooseMap(iphone)).toBeNull();
    expect(chooseMap({ ...iphone, effectiveType: '4g', deviceMemory: 4 })).toBeNull();
  });

  it('follows the wish for the simple map before anything else', () => {
    expect(chooseMap({ ...iphone, webgl2: false, importMaps: false, choice: 'simple' })).toBe('user-choice');
  });

  it('never tries the detailed map where it cannot work, even when it was wished for', () => {
    expect(chooseMap({ ...iphone, webgl2: false, importMaps: false, choice: 'full' })).toBe('no-webgl');
    expect(chooseMap({ ...iphone, importMaps: false, choice: 'full' })).toBe('old-browser');
  });

  it('starts light on weak phones and slow or saved connections', () => {
    expect(chooseMap({ ...iphone, saveData: true })).toBe('light-start');
    for (const effectiveType of ['slow-2g', '2g', '3g']) {
      expect(chooseMap({ ...iphone, effectiveType })).toBe('light-start');
    }
    expect(chooseMap({ ...iphone, deviceMemory: 2 })).toBe('light-start');
    expect(chooseMap({ ...iphone, deviceMemory: 0.5 })).toBe('light-start');
  });

  it('gives the detailed map to a weak phone whose driver wants it', () => {
    const weak = { ...iphone, saveData: true, effectiveType: '2g', deviceMemory: 1 };
    expect(chooseMap({ ...weak, choice: 'full' })).toBeNull();
  });
});

describe('createBasemapWatchdog', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = (isCounting: () => boolean = () => true) => {
    const onFail = vi.fn();
    const dog = createBasemapWatchdog({ patienceMs: 6000, maxTileErrors: 4, isCounting, onFail });
    return { dog, onFail };
  };

  it('reports failure once when no tile arrives in time', () => {
    const { onFail } = setup();
    vi.advanceTimersByTime(5500);
    expect(onFail).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('does not count time while the page is hidden or offline', () => {
    let counting = false;
    const { onFail } = setup(() => counting);
    vi.advanceTimersByTime(120_000);
    expect(onFail).not.toHaveBeenCalled();
    counting = true;
    vi.advanceTimersByTime(6500);
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('is disarmed for good by the first loaded tile', () => {
    const { dog, onFail } = setup();
    dog.tileLoaded();
    for (let i = 0; i < 10; i++) dog.tileFailed();
    vi.advanceTimersByTime(60_000);
    expect(onFail).not.toHaveBeenCalled();
  });

  it('gives up early after repeated tile errors with no success', () => {
    const { dog, onFail } = setup();
    dog.tileFailed();
    dog.tileFailed();
    dog.tileFailed();
    expect(onFail).not.toHaveBeenCalled();
    dog.tileFailed();
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('gives up at once when the map style cannot be loaded', () => {
    const { dog, onFail } = setup();
    dog.styleFailed();
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('stays silent after dispose', () => {
    const { dog, onFail } = setup();
    dog.dispose();
    dog.styleFailed();
    vi.advanceTimersByTime(60_000);
    expect(onFail).not.toHaveBeenCalled();
  });
});

describe('createGapWatch', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    const map = { isWaiting: true };
    const onStuck = vi.fn();
    const watch = createGapWatch({ patienceMs: 6000, isWaiting: () => map.isWaiting, onStuck });
    return { map, watch, onStuck };
  };

  it('reports tiles that are missing while nothing arrives', () => {
    const { onStuck } = setup();
    vi.advanceTimersByTime(5500);
    expect(onStuck).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(onStuck).toHaveBeenCalledTimes(1);
  });

  it('gives a slow connection more time with every tile that arrives', () => {
    const { watch, onStuck } = setup();
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(5000);
      watch.tileLoaded();
    }
    expect(onStuck).not.toHaveBeenCalled();
  });

  it('starts over once the map is complete', () => {
    const { map, onStuck } = setup();
    vi.advanceTimersByTime(5000);
    map.isWaiting = false;
    vi.advanceTimersByTime(60_000);
    map.isWaiting = true;
    vi.advanceTimersByTime(5000);
    expect(onStuck).not.toHaveBeenCalled();
  });

  it('reports again while the tiles stay away', () => {
    const { onStuck } = setup();
    vi.advanceTimersByTime(18_000);
    expect(onStuck).toHaveBeenCalledTimes(3);
  });

  it('stays silent after dispose', () => {
    const { watch, onStuck } = setup();
    watch.dispose();
    vi.advanceTimersByTime(60_000);
    expect(onStuck).not.toHaveBeenCalled();
  });
});

describe('rasterTilesInView', () => {
  const tampere = { lat: 61.4978, lng: 23.761, zoom: 11.4 };

  it('lists every image a small view needs', () => {
    expect(rasterTilesInView('https://osm.test/{z}/{x}/{y}.png', tampere, { width: 300, height: 100 })).toEqual([
      'https://osm.test/12/2317/1154.png',
      'https://osm.test/12/2318/1154.png',
    ]);
  });

  it('fills in the address the way each provider writes it', () => {
    expect(rasterTilesInView('https://esri.test/{z}/{y}/{x}', tampere, { width: 10, height: 10 })).toEqual([
      'https://esri.test/12/1154/2318',
    ]);
  });

  it('asks for as many images as the lightweight map does on a desktop', () => {
    const urls = rasterTilesInView('{z}/{x}/{y}', tampere, { width: 776, height: 740 });
    expect(new Set(urls).size).toBe(16);
    expect(urls).toHaveLength(16);
  });
});

describe('toRasterZoom', () => {
  it('adds the one level that separates 512 px vector zooms from 256 px raster zooms', () => {
    expect(toRasterZoom(11.4)).toBe(12);
    expect(toRasterZoom(16.4)).toBe(17);
  });

  it('never exceeds the deepest OpenStreetMap level', () => {
    expect(toRasterZoom(18.7)).toBe(19);
  });
});

describe('createMoveQueue', () => {
  it('moves at once while the map is visible', () => {
    const move = vi.fn();
    createMoveQueue(() => true).run(move);
    expect(move).toHaveBeenCalledTimes(1);
  });

  it('holds the latest move back until a hidden map is shown', () => {
    let visible = false;
    const queue = createMoveQueue(() => visible);
    const first = vi.fn();
    const second = vi.fn();
    queue.run(first);
    queue.run(second);
    queue.flush();
    expect(second).not.toHaveBeenCalled();

    visible = true;
    queue.flush();
    queue.flush();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('drops a held move once a newer one has run', () => {
    let visible = false;
    const queue = createMoveQueue(() => visible);
    const held = vi.fn();
    queue.run(held);
    visible = true;
    queue.run(vi.fn());
    queue.flush();
    expect(held).not.toHaveBeenCalled();
  });
});
