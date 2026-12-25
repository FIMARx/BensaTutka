/** Why the lightweight raster map is shown instead of the vector map. */
export type RasterFallbackReason =
  | 'no-webgl'
  | 'tiles-blocked'
  | 'init-failed'
  | 'user-choice'
  | 'old-browser'
  | 'light-start';

export interface PhoneAbilities {
  webgl2: boolean;
  /** Safari has them from 16.4 on. Its older versions cannot run the vector map's files. */
  importMaps: boolean;
  /** What the driver chose on this device */
  choice: 'simple' | 'full' | null;
  saveData: boolean;
  /** Only some browsers tell these two */
  effectiveType?: string;
  deviceMemory?: number;
}

const SLOW_CONNECTIONS = ['slow-2g', '2g', '3g'];
const LITTLE_MEMORY_GB = 2;

export const canShowVectorMap = (phone: PhoneAbilities) => phone.webgl2 && phone.importMaps;

/** Null for the vector map, otherwise why this phone starts with the lightweight one. */
export function chooseMap(phone: PhoneAbilities): RasterFallbackReason | null {
  if (phone.choice === 'simple') return 'user-choice';
  if (!phone.webgl2) return 'no-webgl';
  if (!phone.importMaps) return 'old-browser';
  if (phone.choice === 'full') return null;
  const isWeak =
    phone.saveData ||
    SLOW_CONNECTIONS.includes(phone.effectiveType ?? '') ||
    (phone.deviceMemory !== undefined && phone.deviceMemory <= LITTLE_MEMORY_GB);
  return isWeak ? 'light-start' : null;
}

export interface MapView {
  lat: number;
  lng: number;
  /** MapLibre zoom level; convert with toRasterZoom / toVectorZoom for Leaflet. */
  zoom: number;
}

/** OpenStreetMap serves raster tiles up to this level. */
export const RASTER_MAX_ZOOM = 19;
const RASTER_TILE_PX = 256;

export const RASTER_TILES = {
  // OpenStreetMap's own tiles: no API key, and not hosted on the same network as the vector map.
  // Policy: visible attribution, no prefetching, no offline copies. https://operations.osmfoundation.org/policies/tiles/
  standard: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  satellite:
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
};

/**
 * True only when a WebGL 2 context can be created. MapLibre 6 asks for nothing else, so WebGL 1 is
 * not enough. Hardened browsers (LibreWolf, Tor) return null or throw.
 */
export function supportsWebGL2(createCanvas: () => { getContext(id: string): unknown }): boolean {
  try {
    return Boolean(createCanvas().getContext('webgl2'));
  } catch {
    return false;
  }
}

/** MapLibre draws 512 px tiles, Leaflet 256 px: the same scale is one level deeper in Leaflet. */
export function toRasterZoom(vectorZoom: number): number {
  return Math.min(RASTER_MAX_ZOOM, Math.round(vectorZoom + 1));
}

export function toVectorZoom(rasterZoom: number): number {
  return rasterZoom - 1;
}

/** Addresses of the raster tiles that fill a map of this size around the middle of the view. */
export function rasterTilesInView(
  template: string,
  view: MapView,
  size: { width: number; height: number }
): string[] {
  const z = toRasterZoom(view.zoom);
  const x = ((view.lng + 180) / 360) * 2 ** z;
  const y = ((1 - Math.asinh(Math.tan((view.lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;
  const halfWidth = size.width / RASTER_TILE_PX / 2;
  const halfHeight = size.height / RASTER_TILE_PX / 2;

  const urls: string[] = [];
  for (let row = Math.floor(y - halfHeight); row <= Math.floor(y + halfHeight); row++) {
    for (let column = Math.floor(x - halfWidth); column <= Math.floor(x + halfWidth); column++) {
      urls.push(template.replace('{z}', `${z}`).replace('{x}', `${column}`).replace('{y}', `${row}`));
    }
  }
  return urls;
}

export interface BasemapWatchdog {
  tileLoaded: () => void;
  tileFailed: () => void;
  styleFailed: () => void;
  dispose: () => void;
}

const TICK_MS = 500;

/**
 * Notices a vector map that will never appear. A request can also hang without ever failing, so
 * waiting for errors is not enough: time without a single basemap tile counts as well, but only
 * while the page is visible and online.
 */
export function createBasemapWatchdog(options: {
  patienceMs: number;
  maxTileErrors: number;
  isCounting: () => boolean;
  onFail: () => void;
}): BasemapWatchdog {
  let waitedMs = 0;
  let tileErrors = 0;
  let finished = false;

  const timer = setInterval(() => {
    if (!options.isCounting()) return;
    waitedMs += TICK_MS;
    if (waitedMs >= options.patienceMs) fail();
  }, TICK_MS);

  function finish() {
    finished = true;
    clearInterval(timer);
  }

  function fail() {
    if (finished) return;
    finish();
    options.onFail();
  }

  return {
    tileLoaded: finish,
    tileFailed: () => {
      tileErrors += 1;
      if (tileErrors >= options.maxTileErrors) fail();
    },
    styleFailed: fail,
    dispose: finish,
  };
}

/**
 * Notices holes in a map that did start: a connection can stall after the first few tiles. Every
 * tile that arrives gives the others more time. Reports again for as long as the holes stay.
 */
export function createGapWatch(options: {
  patienceMs: number;
  /** Are tiles missing that could arrive right now? */
  isWaiting: () => boolean;
  onStuck: () => void;
}) {
  let waitedMs = 0;
  const timer = setInterval(() => {
    waitedMs = options.isWaiting() ? waitedMs + TICK_MS : 0;
    if (waitedMs < options.patienceMs) return;
    waitedMs = 0;
    options.onStuck();
  }, TICK_MS);

  return {
    tileLoaded: () => {
      waitedMs = 0;
    },
    dispose: () => clearInterval(timer),
  };
}

/** What the map last showed. Both map engines share it, so switching between them keeps the view. */
export interface MapMemory {
  view: MapView | null;
  /** Timestamp of the last focus request already carried out. */
  focusTs: number | null;
  /** Coordinates of the route the view was last fitted to. */
  fittedRoute: [number, number][] | null;
}

/**
 * Holds a camera move back while the map is hidden. Phones open on the station list, and a route
 * cannot be fitted into a 0 x 0 box.
 */
export function createMoveQueue(isVisible: () => boolean) {
  let held: (() => void) | null = null;
  return {
    run(move: () => void) {
      held = null;
      if (isVisible()) move();
      else held = move;
    },
    /** Call when the map changes size. */
    flush() {
      if (!held || !isVisible()) return;
      const move = held;
      held = null;
      move();
    },
  };
}
