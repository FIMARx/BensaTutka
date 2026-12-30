import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowsClockwise, Crosshair, GlobeHemisphereWest, Info, MapTrifold, X } from '@phosphor-icons/react';
import {
  RASTER_MAX_ZOOM,
  RASTER_TILES,
  createBasemapWatchdog,
  createMoveQueue,
  toRasterZoom,
  toVectorZoom,
  type RasterFallbackReason,
} from '../engine/mapEngine';
import { coverStyle, visibleMiddle } from '../engine/mapCover';
import { BRAND_COLORS, type EvaluatedStation } from '../types/fuel';
import type { MapEngineProps } from './FuelMap';
import { levelOf } from '../engine/priceLevel';
import { pinSpacing } from '../engine/pinSpacing';
import { AGE_MIN_ZOOM, createPinButton, createRouteEndpoint } from './mapPins';

interface RasterFallbackMapProps extends MapEngineProps {
  reason: RasterFallbackReason;
  /** Missing when the browser has no WebGL at all. */
  onTryFullMap?: () => void;
}

const PILL_MIN_ZOOM = 11;
const NOTICE_VISIBLE_MS = 12_000;

function link(href: string, text: string): string {
  return `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
}

function osmAttribution(fi: boolean): string {
  return `© ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap')} contributors · ${link(
    'https://www.openstreetmap.org/fixthemap',
    fi ? 'Korjaa karttaa' : 'Fix the map'
  )}`;
}

function centeredIcon(content: HTMLElement): L.DivIcon {
  const wrapper = document.createElement('div');
  wrapper.style.transform = 'translate(-50%, -50%)';
  wrapper.style.width = 'max-content';
  wrapper.appendChild(content);
  return L.divIcon({ html: wrapper, className: 'bt-raster-pin', iconSize: [0, 0] });
}

function reasonText(reason: RasterFallbackReason, fi: boolean): string {
  switch (reason) {
    case 'no-webgl':
      return fi
        ? 'Selaimesi estää WebGL:n, joten käytössä on kevyt kartta.'
        : 'Your browser has WebGL turned off, so this is the lightweight map.';
    case 'tiles-blocked':
      return fi
        ? 'Täysi kartta ei latautunut, joten käytössä on kevyt kartta.'
        : 'The full map did not load, so this is the lightweight map.';
    case 'user-choice':
      return fi ? 'Kevyt kartta on käytössä.' : 'The lightweight map is on.';
    case 'old-browser':
      return fi
        ? 'Selaimesi on liian vanha täyteen karttaan, joten käytössä on kevyt kartta.'
        : 'Your browser is too old for the full map, so this is the lightweight map.';
    case 'light-start':
      return fi
        ? 'Kevyt kartta avautuu nopeasti ja säästää dataa.'
        : 'The lightweight map opens fast and saves data.';
    case 'init-failed':
      return fi
        ? 'Täysi kartta ei käynnistynyt, joten käytössä on kevyt kartta.'
        : 'The full map did not start, so this is the lightweight map.';
  }
}

/**
 * Map without WebGL for privacy browsers (LibreWolf, hardened Firefox, Tor) and for connections on
 * which the vector map does not load. Same station pills as the vector map.
 */
export const RasterFallbackMap: React.FC<RasterFallbackMapProps> = ({
  stations,
  levels,
  selectedStationId,
  hoveredStationId = null,
  onSelectStation,
  userLocation,
  initialZoom,
  showUserLocation,
  focusTarget,
  activeRoute,
  resolvedTheme,
  mapLayerMode,
  onChangeMapLayerMode,
  onRequestGps,
  onMapViewportMoved,
  hideSuspiciousPrices = false,
  reason,
  cover,
  lang,
  memory,
  onTryFullMap,
}) => {
  const fi = lang === 'fi';
  const satellite = mapLayerMode === 'satellite';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);

  const [tilesFailed, setTilesFailed] = useState(false);
  const [tileAttempt, setTileAttempt] = useState(0);
  const [noticeOpen, setNoticeOpen] = useState(true);
  const [moves] = useState(() => createMoveQueue(() => Boolean(containerRef.current?.clientWidth)));

  const latest = useRef({
    stations,
    levels,
    selectedStationId,
    hoveredStationId,
    activeRoute,
    hideSuspiciousPrices,
    lang,
    onSelectStation,
    onMapViewportMoved,
    cover,
  });
  latest.current = {
    stations,
    levels,
    selectedStationId,
    hoveredStationId,
    activeRoute,
    hideSuspiciousPrices,
    lang,
    onSelectStation,
    onMapViewportMoved,
    cover,
  };

  const syncPins = useCallback(() => {
    const map = mapRef.current;
    const layer = pinLayerRef.current;
    if (!map || !layer) return;

    const { stations: all, selectedStationId: selectedId, hoveredStationId: hoveredId } = latest.current;
    layer.clearLayers();
    const zoom = map.getZoom();
    const bounds = map.getBounds().pad(0.1);
    const showPills = Boolean(latest.current.activeRoute) || zoom >= PILL_MIN_ZOOM;

    const pills: EvaluatedStation[] = [];
    const pillIds = new Set<string>();
    const addPill = (item: EvaluatedStation) => {
      if (pillIds.has(item.station.id)) return;
      pills.push(item);
      pillIds.add(item.station.id);
    };

    for (const item of all) {
      const id = item.station.id;
      if (id === selectedId || id === hoveredId) addPill(item);
      else if (item.isBestDeal && bounds.contains([item.station.lat, item.station.lng])) addPill(item);
    }

    const visible = all.filter((item) => bounds.contains([item.station.lat, item.station.lng]));

    if (showPills) {
      const maxPills = zoom >= 13 ? 40 : 24;
      const vectorZoom = toVectorZoom(zoom);
      const spacing = pinSpacing(vectorZoom, map.getCenter().lat, vectorZoom >= AGE_MIN_ZOOM);
      for (const item of visible) {
        if (pills.length >= maxPills) break;
        if (pillIds.has(item.station.id)) continue;
        const overlaps = pills.some(
          (p) =>
            Math.abs(p.station.lat - item.station.lat) < spacing.lat &&
            Math.abs(p.station.lng - item.station.lng) < spacing.lng
        );
        if (!overlaps) addPill(item);
      }
    }

    const dotCap = 700;
    let dots = 0;
    for (const item of visible) {
      if (pillIds.has(item.station.id)) continue;
      if (dots++ >= dotCap) break;
      const dot = L.circleMarker([item.station.lat, item.station.lng], {
        radius: showPills ? 4 : 5,
        color: '#FFFFFF',
        weight: 1.2,
        fillColor: BRAND_COLORS[item.station.brand],
        fillOpacity: 0.95,
      });
      dot.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        latest.current.onSelectStation(item.station.id);
      });
      dot.addTo(layer);
    }

    for (const item of [...pills].reverse()) {
      const id = item.station.id;
      const pin = createPinButton(
        item,
        {
          selected: id === selectedId,
          hovered: id === hoveredId,
          hideSuspicious: latest.current.hideSuspiciousPrices,
          lang: latest.current.lang,
          level: levelOf(item, latest.current.levels),
          showAge: toVectorZoom(zoom) >= AGE_MIN_ZOOM,
        },
        () => latest.current.onSelectStation(id)
      );
      L.marker([item.station.lat, item.station.lng], {
        icon: centeredIcon(pin),
        zIndexOffset: id === selectedId ? 3000 : id === hoveredId ? 2800 : item.isBestDeal ? 2500 : 1000,
        keyboard: false,
      }).addTo(layer);
    }
  }, []);

  // Create the map once, where the other map engine left off if there was one
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const start = memory.current.view ?? { ...userLocation, zoom: initialZoom ?? 11.4 };
    const map = L.map(container, {
      center: [start.lat, start.lng],
      zoom: toRasterZoom(start.zoom),
      minZoom: 4,
      maxZoom: RASTER_MAX_ZOOM,
      zoomControl: false,
      preferCanvas: true,
    });
    map.attributionControl.setPrefix(false);
    // The remembered place belongs into the middle of what can be seen, not of the whole map
    const middle = visibleMiddle(latest.current.cover);
    const place = map.project([start.lat, start.lng]).subtract([middle.x, middle.y]);
    map.setView(map.unproject(place), map.getZoom(), { animate: false });

    pinLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('moveend', () => {
      syncPins();
      const size = map.getSize();
      const middle = visibleMiddle(latest.current.cover);
      const c = map.containerPointToLatLng([size.x / 2 + middle.x, size.y / 2 + middle.y]);
      const z = toVectorZoom(map.getZoom());
      memory.current.view = { lat: c.lat, lng: c.lng, zoom: z };
      latest.current.onMapViewportMoved?.({ lat: c.lat, lng: c.lng, zoom: z });
    });

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      moves.flush();
    });
    ro.observe(container);
    syncPins();

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      pinLayerRef.current = null;
      routeLayerRef.current = null;
      userMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const zoom = L.control.zoom({
      position: 'bottomright',
      zoomInTitle: fi ? 'Lähennä' : 'Zoom in',
      zoomOutTitle: fi ? 'Loitonna' : 'Zoom out',
    });
    zoom.addTo(map);
    return () => {
      zoom.remove();
    };
  }, [fi]);

  // Basemap images
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const layer = L.tileLayer(satellite ? RASTER_TILES.satellite : RASTER_TILES.standard, {
      maxZoom: RASTER_MAX_ZOOM,
      maxNativeZoom: satellite ? 18 : RASTER_MAX_ZOOM,
      attribution: satellite ? 'Imagery © Esri · Maxar · Earthstar Geographics' : osmAttribution(fi),
    });

    const watchdog = createBasemapWatchdog({
      patienceMs: 10_000,
      maxTileErrors: 6,
      isCounting: () => document.visibilityState === 'visible' && navigator.onLine,
      onFail: () => setTilesFailed(true),
    });
    layer.on('tileload', () => {
      watchdog.tileLoaded();
      setTilesFailed(false);
    });
    layer.on('tileerror', () => watchdog.tileFailed());

    layer.addTo(map);
    layer.bringToBack();

    return () => {
      watchdog.dispose();
      layer.off();
      layer.remove();
    };
  }, [satellite, fi, tileAttempt]);

  // Pills + dots
  useEffect(() => {
    syncPins();
  }, [stations, levels, selectedStationId, hoveredStationId, hideSuspiciousPrices, activeRoute, lang, syncPins]);

  // User location
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!showUserLocation) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }
    const at: L.LatLngExpression = [userLocation.lat, userLocation.lng];
    if (userMarkerRef.current) {
      userMarkerRef.current.setLatLng(at);
      return;
    }
    userMarkerRef.current = L.circleMarker(at, {
      radius: 7,
      color: '#FFFFFF',
      weight: 3,
      fillColor: '#FF6B1A',
      fillOpacity: 1,
      interactive: false,
    }).addTo(map);
  }, [userLocation, showUserLocation]);

  // Go to a requested place, keeping it clear of the station panel
  useEffect(() => {
    if (!focusTarget || memory.current.focusTs === focusTarget.ts) return;
    moves.run(() => {
      const map = mapRef.current;
      if (!map) return;
      memory.current.focusTs = focusTarget.ts;
      const requested = toRasterZoom(focusTarget.zoom ?? 12.2);
      const zoom =
        focusTarget.preserveCloserZoom || !focusTarget.zoom
          ? Math.max(map.getZoom(), requested)
          : requested;
      const target = map.project([focusTarget.lat, focusTarget.lng], zoom);
      const middle = visibleMiddle(latest.current.cover);
      map.setView(map.unproject(target.subtract([middle.x, middle.y]), zoom), zoom);
    });
  }, [focusTarget, memory, moves]);

  // Route line with its two ends
  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!activeRoute || activeRoute.coordinates.length < 2) {
      memory.current.fittedRoute = null;
      return;
    }
    const line = activeRoute.coordinates.map(([lng, lat]) => [lat, lng] as L.LatLngTuple);
    L.polyline(line, { color: '#0B0C0E', weight: 9, opacity: 0.55, lineCap: 'round' }).addTo(layer);
    const drawn = L.polyline(line, { color: '#FF6B1A', weight: 5, opacity: 0.95, lineCap: 'round' }).addTo(layer);
    for (const [label, hub] of [['A', activeRoute.from], ['B', activeRoute.to]] as const) {
      L.marker([hub.lat, hub.lng], {
        icon: centeredIcon(createRouteEndpoint(label)),
        interactive: false,
        keyboard: false,
        zIndexOffset: 2000,
      }).addTo(layer);
    }
    if (memory.current.fittedRoute === activeRoute.coordinates) return;
    moves.run(() => {
      memory.current.fittedRoute = activeRoute.coordinates;
      const { cover } = latest.current;
      const edge = cover.bottom > 0 ? { x: 28, y: 28 } : { x: 50, y: 65 };
      map.fitBounds(drawn.getBounds(), {
        paddingTopLeft: [edge.x + cover.left, edge.y + cover.top],
        paddingBottomRight: [edge.x + cover.right, edge.y + cover.bottom],
      });
    });
  }, [activeRoute, memory, moves]);

  // The explanation steps aside by itself; the info button brings it back
  useEffect(() => {
    if (!noticeOpen) return;
    const timer = window.setTimeout(() => setNoticeOpen(false), NOTICE_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [noticeOpen]);

  const controlClass =
    'w-11 h-11 wide:w-10 wide:h-10 items-center justify-center transition-colors cursor-pointer';
  const idleControl = 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]';
  const activeControl = 'text-[var(--accent-text)] bg-[var(--accent-primary-soft)]';
  const layerLabel = satellite
    ? fi
      ? 'Karttanäkymä'
      : 'Street map'
    : fi
    ? 'Satelliittinäkymä'
    : 'Satellite view';
  const gpsLabel = fi ? 'Keskitä omaan sijaintiin' : 'Center on my location';
  const infoLabel = fi ? 'Tietoa kartasta' : 'About this map';

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[var(--bg-canvas)] bt-raster ${
        resolvedTheme === 'dark' && !satellite ? 'bt-raster--dark' : ''
      }`}
      style={coverStyle(cover)}
    >
      <div ref={containerRef} className="w-full h-full" />

      {(tilesFailed || noticeOpen) && (
        <div
          role="status"
          className={`bt-map-notice absolute left-3.5 z-[1000] flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] wide:bg-[var(--bg-surface)]/95 wide:backdrop-blur-md border border-[var(--border-strong)] shadow-[var(--shadow-md)] text-[12px] leading-snug text-[var(--text-secondary)] max-w-[min(320px,calc(100%-90px))]`}
        >
          <Info
            size={15}
            weight="duotone"
            className={`shrink-0 mt-0.5 ${
              tilesFailed ? 'text-[var(--signal-warn)]' : 'text-[var(--accent-text)]'
            }`}
          />
          <div className="space-y-1">
            <p>
              {tilesFailed
                ? fi
                  ? 'Karttakuvia ei voitu ladata. Tarkista yhteys tai mainosten esto. Asemalista toimii silti.'
                  : "Map images can't be loaded. Check your connection or ad blocker. The station list still works."
                : reasonText(reason, fi)}
            </p>
            {tilesFailed ? (
              <button
                type="button"
                onClick={() => {
                  setTilesFailed(false);
                  setTileAttempt((n) => n + 1);
                }}
                className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                <ArrowsClockwise size={12} weight="bold" />
                {fi ? 'Yritä uudelleen' : 'Try again'}
              </button>
            ) : (
              onTryFullMap && (
                <button
                  type="button"
                  onClick={onTryFullMap}
                  className="font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  {fi ? 'Lataa täysi kartta' : 'Load the full map'}
                </button>
              )
            )}
          </div>
          {!tilesFailed && (
            <button
              type="button"
              onClick={() => setNoticeOpen(false)}
              aria-label={fi ? 'Sulje' : 'Close'}
              className="shrink-0 -mr-1 p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X size={13} weight="bold" />
            </button>
          )}
        </div>
      )}

      <div
        className="bt-map-controls absolute z-[1000] flex flex-col rounded-xl overflow-hidden bg-[var(--bg-surface)] wide:bg-[var(--bg-surface)]/92 wide:backdrop-blur-md border border-[var(--border-strong)] shadow-[var(--shadow-md)] divide-y divide-[var(--border-subtle)]"
      >
        <button
          type="button"
          onClick={() => onChangeMapLayerMode(satellite ? 'standard' : 'satellite')}
          aria-pressed={satellite}
          aria-label={layerLabel}
          title={layerLabel}
          className={`inline-flex ${controlClass} ${satellite ? activeControl : idleControl}`}
        >
          {satellite ? <MapTrifold size={19} weight="duotone" /> : <GlobeHemisphereWest size={19} />}
        </button>
        <button
          type="button"
          onClick={onRequestGps}
          aria-label={gpsLabel}
          title={gpsLabel}
          className={`hidden wide:inline-flex ${controlClass} ${idleControl}`}
        >
          <Crosshair size={19} />
        </button>
        <button
          type="button"
          onClick={() => setNoticeOpen((open) => !open)}
          aria-expanded={noticeOpen}
          aria-label={infoLabel}
          title={infoLabel}
          className={`inline-flex ${controlClass} ${idleControl}`}
        >
          <Info size={19} />
        </button>
      </div>
    </div>
  );
};
