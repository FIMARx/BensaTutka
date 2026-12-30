import React, { Component, Suspense, lazy, useCallback, useRef, useState } from 'react';
import {
  canShowVectorMap,
  chooseMap,
  supportsWebGL2,
  type MapMemory,
  type PhoneAbilities,
  type RasterFallbackReason,
} from '../engine/mapEngine';
import type { MapCover } from '../engine/mapCover';
import type { PriceLevel } from '../engine/priceLevel';
import { withTimeout } from '../engine/withTimeout';
import { connection } from '../services/connection';
import type { Language } from '../i18n/translations';
import type { ActiveRoute, EvaluatedStation } from '../types/fuel';

export type MapLayerMode = 'standard' | 'satellite';

export interface FuelMapProps {
  stations: EvaluatedStation[];
  /** What each price is worth compared with its neighbours, by station */
  levels: Map<string, PriceLevel>;
  selectedStationId: string | null;
  hoveredStationId?: string | null;
  onSelectStation: (id: string) => void;
  userLocation: { lat: number; lng: number };
  /** Saved map zoom to restore cleanly on reload (defaults to 11.4). */
  initialZoom?: number;
  /** False while `userLocation` is only an estimate: then no "you are here" dot. */
  showUserLocation: boolean;
  focusTarget: {
    lat: number;
    lng: number;
    zoom?: number;
    preserveCloserZoom?: boolean;
    ts: number;
  } | null;
  activeRoute: ActiveRoute | null;
  resolvedTheme: 'dark' | 'light';
  mapLayerMode: MapLayerMode;
  onChangeMapLayerMode: (mode: MapLayerMode) => void;
  onRequestGps: () => void;
  onMapViewportMoved?: (view: { lat: number; lng: number; zoom: number }) => void;
  hideSuspiciousPrices?: boolean;
  /** What lies over the map: search, sheet or station panel. Keep it the same object while it is equal. */
  cover: MapCover;
  lang: Language;
}

export interface MapEngineProps extends FuelMapProps {
  memory: React.RefObject<MapMemory>;
}

const MAP_FILES_TIMEOUT_MS = 12_000;

// Loaded on demand: a browser without WebGL never downloads MapLibre, and a map file that hangs
// cannot keep the rest of the app from starting.
const VectorMap = lazy(() =>
  withTimeout(import('./VectorMap'), MAP_FILES_TIMEOUT_MS).then((mod) => ({ default: mod.VectorMap }))
);
const RasterFallbackMap = lazy(() =>
  withTimeout(import('./RasterFallbackMap'), MAP_FILES_TIMEOUT_MS).then((mod) => ({
    default: mod.RasterFallbackMap,
  }))
);

const MAP_ENGINE_STORAGE_KEY = 'bensatutka_map_engine';

type MapChoice = PhoneAbilities['choice'];

const asChoice = (value: string | null): MapChoice =>
  value === 'simple' || value === 'full' ? value : null;

/** `?map=simple` and `?map=full` choose the map for this device. */
function readMapChoice(): MapChoice {
  const wanted = asChoice(new URLSearchParams(window.location.search).get('map'));
  try {
    if (wanted) window.localStorage.setItem(MAP_ENGINE_STORAGE_KEY, wanted);
    return asChoice(window.localStorage.getItem(MAP_ENGINE_STORAGE_KEY));
  } catch {
    return wanted; // storage may be blocked in privacy modes
  }
}

function readAbilities(): PhoneAbilities {
  const { deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  return {
    webgl2: supportsWebGL2(() => document.createElement('canvas')),
    importMaps: HTMLScriptElement.supports?.('importmap') === true,
    choice: readMapChoice(),
    saveData: connection()?.saveData === true,
    effectiveType: connection()?.effectiveType,
    deviceMemory,
  };
}

interface MapErrorBoundaryProps {
  lang: Language;
  /** Called when the map inside fails. Without it, a message with a reload button is shown. */
  onFail?: () => void;
  children: React.ReactNode;
}

/** Keeps a broken map from taking the prices and the rest of the app down with it. */
class MapErrorBoundary extends Component<MapErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFail?.();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.onFail) return null;
    const fi = this.props.lang === 'fi';
    return (
      <div className="w-full h-full flex items-center justify-center p-6 bg-[var(--bg-canvas)]">
        <div
          role="alert"
          className="max-w-sm text-center p-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          <p className="font-semibold text-[var(--text-primary)]">
            {fi ? 'Karttaa ei voitu ladata' : "The map can't be loaded"}
          </p>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {fi ? 'Hinnat ja asemalista toimivat silti.' : 'Prices and the station list still work.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 px-4 h-9 rounded-lg text-sm font-semibold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] cursor-pointer"
          >
            {fi ? 'Lataa sivu uudelleen' : 'Reload the page'}
          </button>
        </div>
      </div>
    );
  }
}

/**
 * Picks the map engine: the WebGL vector map by default, or a WebGL-free raster map for privacy
 * browsers (LibreWolf, hardened Firefox, Tor), for old and weak phones and slow connections, and
 * when the vector map does not load.
 */
export const FuelMap: React.FC<FuelMapProps> = (props) => {
  const { lang } = props;
  const memory = useRef<MapMemory>({ view: null, focusTs: null, fittedRoute: null });
  const vectorFilesFailed = useRef(false);
  const [phone] = useState(readAbilities);
  const [fallback, setFallback] = useState<RasterFallbackReason | null>(() => chooseMap(phone));

  const handleVectorMapFailed = useCallback(() => {
    vectorFilesFailed.current = true;
    setFallback('init-failed');
  }, []);

  const handleTryFullMap = useCallback(() => {
    try {
      window.localStorage.setItem(MAP_ENGINE_STORAGE_KEY, 'full');
    } catch {
      // storage may be blocked in privacy modes
    }
    // The browser keeps waiting for the same file when an import hangs; only a reload asks again
    if (vectorFilesFailed.current) window.location.reload();
    else setFallback(null);
  }, []);

  return (
    <MapErrorBoundary
      key={fallback ? 'raster' : 'vector'}
      lang={lang}
      onFail={fallback ? undefined : handleVectorMapFailed}
    >
      <Suspense
        fallback={
          <div
            role="status"
            className="w-full h-full flex items-center justify-center bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]"
          >
            {lang === 'fi' ? 'Ladataan karttaa…' : 'Loading map…'}
          </div>
        }
      >
        {fallback ? (
          <RasterFallbackMap
            {...props}
            memory={memory}
            reason={fallback}
            onTryFullMap={canShowVectorMap(phone) ? handleTryFullMap : undefined}
          />
        ) : (
          <VectorMap {...props} memory={memory} onUnavailable={setFallback} />
        )}
      </Suspense>
    </MapErrorBoundary>
  );
};
