import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Crosshair, GlobeHemisphereWest, MapTrifold } from '@phosphor-icons/react';
import { BRAND_COLORS, type ActiveRoute, type EvaluatedStation } from '../types/fuel';
import { buildSelectedStationHighlightGeoJson } from '../engine/buildingHighlight';
import {
  RASTER_TILES,
  createBasemapWatchdog,
  createGapWatch,
  createMoveQueue,
  rasterTilesInView,
  type BasemapWatchdog,
  type RasterFallbackReason,
} from '../engine/mapEngine';
import { withTimeout } from '../engine/withTimeout';
import { levelOf } from '../engine/priceLevel';
import { pinSpacing } from '../engine/pinSpacing';
import { coverStyle, isCovered } from '../engine/mapCover';
import type { MapEngineProps, MapLayerMode } from './FuelMap';
import { AGE_MIN_ZOOM, createPinButton, createRouteEndpoint } from './mapPins';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

// Work around an upstream MapLibre v6 bug where GeoJSONSource.onRemove() and unloadTile()
// call `actor.sendAsync(...)` without checking if `actorPromise` resolved to undefined during
// teardown, style switches, or background tab worker eviction.
interface GeoJsonProtoInternal {
  actorPromise?: Promise<{ sendAsync?: (...args: unknown[]) => Promise<unknown> } | undefined>;
  onRemove?: () => void;
  unloadTile?: (tile: unknown) => Promise<void>;
  __btPatched?: boolean;
}
const geoJsonProto = maplibregl.GeoJSONSource?.prototype as unknown as
  | GeoJsonProtoInternal
  | undefined;
if (geoJsonProto && !geoJsonProto.__btPatched) {
  geoJsonProto.__btPatched = true;
  const noopActor = { sendAsync: () => Promise.resolve() };
  const safeActor = (
    promise: Promise<{ sendAsync?: (...args: unknown[]) => Promise<unknown> } | undefined> | undefined
  ) =>
    Promise.resolve(promise).then(
      (actor) => (actor && typeof actor.sendAsync === 'function' ? actor : noopActor),
      () => noopActor
    );

  const origOnRemove = geoJsonProto.onRemove;
  if (typeof origOnRemove === 'function') {
    geoJsonProto.onRemove = function onRemoveSafe(this: GeoJsonProtoInternal) {
      this.actorPromise = safeActor(this.actorPromise);
      return origOnRemove.call(this);
    };
  }

  const origUnloadTile = geoJsonProto.unloadTile;
  if (typeof origUnloadTile === 'function') {
    geoJsonProto.unloadTile = async function unloadTileSafe(
      this: GeoJsonProtoInternal,
      tile: unknown
    ) {
      this.actorPromise = safeActor(this.actorPromise);
      try {
        return await origUnloadTile.call(this, tile);
      } catch {
        // Ignore teardown race when worker already stopped
      }
    };
  }
}

interface VectorMapProps extends MapEngineProps {
  onUnavailable: (reason: RasterFallbackReason) => void;
}

/** Time without a new basemap tile after which the lightweight map takes over. */
const BASEMAP_PATIENCE_MS = 8000;
const BASEMAP_MAX_TILE_ERRORS = 4;
const LIGHTWEIGHT_TILES_TIMEOUT_MS = 5000;

const FINNISH_CONTROL_TEXTS = {
  'AttributionControl.ToggleAttribution': 'Näytä tai piilota karttatiedot',
  'Map.Title': 'Kartta',
  'NavigationControl.ResetBearing': 'Käännä pohjoinen ylös',
  'NavigationControl.ZoomIn': 'Lähennä',
  'NavigationControl.ZoomOut': 'Loitonna',
};

const STYLE_URLS: Record<'dark' | 'light', string> = {
  dark: 'https://tiles.openfreemap.org/styles/fiord',
  light: 'https://tiles.openfreemap.org/styles/liberty',
};

const canLoadTiles = (container?: HTMLElement | null) =>
  document.visibilityState === 'visible' &&
  navigator.onLine &&
  (!container || container.clientWidth > 0);

function allLoad(urls: string[], timeoutMs: number): Promise<boolean> {
  const images = urls.map((url) => {
    const image = new Image();
    image.src = url;
    return image.decode();
  });
  return withTimeout(Promise.all(images), timeoutMs).then(
    () => true,
    () => false
  );
}

function buildSatelliteStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      'esri-satellite': {
        type: 'raster',
        tiles: [RASTER_TILES.satellite],
        tileSize: 256,
        attribution: 'Imagery © Esri · Maxar · Earthstar Geographics',
        maxzoom: 18,
      },
      'esri-labels': {
        type: 'raster',
        tiles: [
          'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
      },
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
      },
    },
    layers: [
      {
        id: 'satellite-imagery',
        type: 'raster',
        source: 'esri-satellite',
        paint: { 'raster-saturation': -0.05, 'raster-contrast': 0.06 },
      },
      // Invisible vector probe so building footprints stay queryable directly over Satellite roofs
      {
        id: 'bt-sat-building-probe',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 13,
        paint: { 'fill-color': '#000000', 'fill-opacity': 0.001 },
      },
      {
        id: 'satellite-labels',
        type: 'raster',
        source: 'esri-labels',
        paint: { 'raster-opacity': 0.85 },
      },
    ],
  };
}

const CLUSTER_SOURCE_ID = 'bt-stations-geojson';
const CLUSTER_CIRCLE_LAYER = 'bt-cluster-circles';
const CLUSTER_COUNT_LAYER = 'bt-cluster-counts';
const UNCLUSTERED_DOT_LAYER = 'bt-unclustered-dots';
const BUILDINGS_3D_LAYER = 'bt-3d-buildings';
const SELECTED_BUILDING_SOURCE_ID = 'bt-selected-building-geojson';
const SELECTED_BUILDING_FILL_LAYER = 'bt-selected-building-fill';
const SELECTED_BUILDING_GLOW_LAYER = 'bt-selected-building-glow';
const SELECTED_BUILDING_OUTLINE_LAYER = 'bt-selected-building-outline';
const SELECTED_BUILDING_3D_LAYER = 'bt-selected-building-3d';
const BUILDING_HIGHLIGHT_MIN_ZOOM = 13.2;

// Strictly separated zoom threshold: clusters ONLY below 10.0, price pills ONLY at >= 10.0
const CLUSTER_MAX_ZOOM = 9;
const PILL_MIN_ZOOM = 10.0;

/**
 * Elevates OpenFreeMap's default flat dark style into a crisp Nordic Cockpit Dark basemap:
 * deep navy sea & lakes, dark pine parks, lit motorways/ring roads, and readable labels.
 */
function applyNordicCartography(map: maplibregl.Map, theme: 'dark' | 'light', is3D: boolean) {
  const style = map.getStyle();
  if (!style?.layers) return;

  if (theme === 'dark') {
    for (const layer of style.layers) {
      const id = layer.id.toLowerCase();
      try {
        if (layer.type === 'background') {
          map.setPaintProperty(layer.id, 'background-color', '#13171F');
        } else if (layer.type === 'fill') {
          if (id.includes('water')) {
            map.setPaintProperty(layer.id, 'fill-color', '#091322');
          } else if (
            id.includes('park') ||
            id.includes('forest') ||
            id.includes('wood') ||
            id.includes('grass') ||
            id.includes('green')
          ) {
            map.setPaintProperty(layer.id, 'fill-color', '#121E1A');
            map.setPaintProperty(layer.id, 'fill-opacity', 0.85);
          } else if (id.includes('building')) {
            map.setPaintProperty(layer.id, 'fill-color', '#1B212C');
          } else if (id.includes('landuse') || id.includes('residential')) {
            map.setPaintProperty(layer.id, 'fill-color', '#151A23');
          }
        } else if (layer.type === 'line') {
          if (id.includes('waterway')) {
            map.setPaintProperty(layer.id, 'line-color', '#0C1B30');
          } else if (id.includes('motorway') || id.includes('trunk')) {
            if (id.includes('casing')) {
              map.setPaintProperty(layer.id, 'line-color', '#0B0E14');
            } else {
              map.setPaintProperty(layer.id, 'line-color', '#3C4B62');
            }
          } else if (id.includes('primary') || id.includes('secondary')) {
            if (id.includes('casing')) {
              map.setPaintProperty(layer.id, 'line-color', '#0E1219');
            } else {
              map.setPaintProperty(layer.id, 'line-color', '#2A3446');
            }
          } else if (id.includes('road') || id.includes('street') || id.includes('highway')) {
            if (!id.includes('casing')) {
              map.setPaintProperty(layer.id, 'line-color', '#1F2735');
            }
          } else if (id.includes('boundary')) {
            map.setPaintProperty(layer.id, 'line-color', '#2B3548');
          }
        } else if (layer.type === 'symbol') {
          if (id.includes('label') || id.includes('place') || id.includes('city') || id.includes('town')) {
            map.setPaintProperty(layer.id, 'text-color', '#A5B2C6');
            map.setPaintProperty(layer.id, 'text-halo-color', '#0B0F17');
            map.setPaintProperty(layer.id, 'text-halo-width', 1.5);
          } else if (id.includes('road') || id.includes('highway')) {
            map.setPaintProperty(layer.id, 'text-color', '#7F8CA3');
            map.setPaintProperty(layer.id, 'text-halo-color', '#0D1119');
          }
        }
      } catch {
        // Ignore individual layer paint property mismatches across OpenFreeMap updates
      }
    }
  }

  // Add subtle architectural 3D building extrusions when OpenMapTiles vector source is available
  if (map.getLayer(BUILDINGS_3D_LAYER)) {
    map.removeLayer(BUILDINGS_3D_LAYER);
  }
  if (is3D && map.getSource('openmaptiles')) {
    try {
      const labelLayerId = style.layers.find(
        (l) => l.type === 'symbol' && l.layout && 'text-field' in l.layout
      )?.id;

      map.addLayer(
        {
          id: BUILDINGS_3D_LAYER,
          source: 'openmaptiles',
          'source-layer': 'building',
          type: 'fill-extrusion',
          minzoom: 13.5,
          paint: {
            'fill-extrusion-color': theme === 'dark' ? '#1E2634' : '#DCE1EA',
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-opacity': 0.78,
          },
        },
        labelLayerId
      );
    } catch {
      // Skip if source-layer unavailable
    }
  }
}

function toStationsGeoJson(stations: EvaluatedStation[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: stations.map((item) => ({
      type: 'Feature',
      properties: {
        id: item.station.id,
        brandColor: BRAND_COLORS[item.station.brand],
        price: item.effectivePrice,
        minPrice: item.hasPrice && item.effectivePrice > 0 ? item.effectivePrice : 999,
        isBest: item.isBestDeal ? 1 : 0,
      },
      geometry: {
        type: 'Point',
        coordinates: [item.station.lng, item.station.lat],
      },
    })),
  };
}

/** The map style itself; loading it first means the old map stays on screen until the new one is here. */
async function loadStyle(
  mode: MapLayerMode,
  theme: 'dark' | 'light',
  signal: AbortSignal
): Promise<maplibregl.StyleSpecification> {
  if (mode === 'satellite') return buildSatelliteStyle();
  const response = await fetch(STYLE_URLS[theme], { signal });
  if (!response.ok) throw new Error(`Map style answered ${response.status}`);
  return (await response.json()) as maplibregl.StyleSpecification;
}

export const VectorMap: React.FC<VectorMapProps> = ({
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
  cover,
  lang,
  memory,
  onUnavailable,
}) => {
  const fi = lang === 'fi';
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const routeMarkersRef = useRef<maplibregl.Marker[]>([]);

  const [is3D, setIs3D] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [moves] = useState(() => createMoveQueue(() => Boolean(containerRef.current?.clientWidth)));

  /** False from the moment a style is replaced until the new one accepts sources and layers. */
  const styleReadyRef = useRef(false);
  const watchdogRef = useRef<BasemapWatchdog | null>(null);

  const stationsRef = useRef<EvaluatedStation[]>(stations);
  const levelsRef = useRef(levels);
  const selectedIdRef = useRef<string | null>(selectedStationId);
  const hoveredIdRef = useRef<string | null>(hoveredStationId);
  const activeRouteRef = useRef<ActiveRoute | null>(activeRoute);
  const themeRef = useRef<'dark' | 'light'>(resolvedTheme);
  const layerModeRef = useRef<MapLayerMode>(mapLayerMode);
  const is3DRef = useRef<boolean>(is3D);
  const hideSuspiciousRef = useRef<boolean>(hideSuspiciousPrices);
  const langRef = useRef(lang);
  const coverRef = useRef(cover);
  const currentStyleSigRef = useRef<string>(`${mapLayerMode}:${resolvedTheme}`);
  const onSelectRef = useRef(onSelectStation);
  const onViewportMovedRef = useRef(onMapViewportMoved);
  const buildingRafRef = useRef<number | null>(null);
  const lastHighlightSigRef = useRef<string>('');

  stationsRef.current = stations;
  levelsRef.current = levels;
  selectedIdRef.current = selectedStationId;
  hoveredIdRef.current = hoveredStationId;
  activeRouteRef.current = activeRoute;
  themeRef.current = resolvedTheme;
  layerModeRef.current = mapLayerMode;
  is3DRef.current = is3D;
  hideSuspiciousRef.current = hideSuspiciousPrices;
  langRef.current = lang;
  coverRef.current = cover;
  onSelectRef.current = onSelectStation;
  onViewportMovedRef.current = onMapViewportMoved;

  /**
   * Renders sleek Apple-Maps / Airbnb rounded-full price pills strictly when zoomed in (>= 10.0)
   * OR along an active highway route — completely eliminating cluster/pill collisions.
   */
  const syncViewportMarkers = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const all = stationsRef.current;
    const selectedId = selectedIdRef.current;
    const hoveredId = hoveredIdRef.current;
    const route = activeRouteRef.current;
    const zoom = map.getZoom();
    const bounds = map.getBounds();

    const showCityPills = Boolean(route) || zoom >= PILL_MIN_ZOOM;

    const pinnedAlways: EvaluatedStation[] = [];
    const visibleCandidates: EvaluatedStation[] = [];

    for (const item of all) {
      if (item.station.id === selectedId || item.station.id === hoveredId) {
        pinnedAlways.push(item);
        continue;
      }
      if (item.isBestDeal && (showCityPills || zoom >= 8.5)) {
        pinnedAlways.push(item);
        continue;
      }
      if (showCityPills && bounds.contains([item.station.lng, item.station.lat])) {
        visibleCandidates.push(item);
      }
    }

    const chosen: EvaluatedStation[] = [...pinnedAlways];
    const chosenIds = new Set(chosen.map((c) => c.station.id));

    if (showCityPills) {
      const maxViewportPins = route ? 16 : zoom >= 12.2 ? 28 : 16;

      // Always surface quarantined trolls inside city view
      for (const item of visibleCandidates) {
        if (
          item.hasPrice &&
          item.antiTroll.status === 'suspected_troll' &&
          !chosenIds.has(item.station.id)
        ) {
          chosen.push(item);
          chosenIds.add(item.station.id);
        }
      }

      // Generous spatial separation so price pills NEVER overlap each other
      const spacing = pinSpacing(zoom, map.getCenter().lat, zoom >= AGE_MIN_ZOOM);
      for (const item of visibleCandidates) {
        if (chosen.length >= maxViewportPins + pinnedAlways.length) break;
        if (chosenIds.has(item.station.id)) continue;

        const overlaps = chosen.some(
          (c) =>
            Math.abs(c.station.lat - item.station.lat) < spacing.lat &&
            Math.abs(c.station.lng - item.station.lng) < spacing.lng
        );
        if (!overlaps) {
          chosen.push(item);
          chosenIds.add(item.station.id);
        }
      }
    }

    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();

    const ordered = [...chosen].reverse();
    for (const item of ordered) {
      const btn = createPinButton(
        item,
        {
          selected: item.station.id === selectedId,
          hovered: item.station.id === hoveredId,
          hideSuspicious: hideSuspiciousRef.current,
          lang: langRef.current,
          level: levelOf(item, levelsRef.current),
          showAge: zoom >= AGE_MIN_ZOOM,
        },
        () => onSelectRef.current(item.station.id)
      );

      const wrapper = document.createElement('div');
      wrapper.style.zIndex =
        item.station.id === selectedId
          ? '30'
          : item.station.id === hoveredId
          ? '28'
          : item.isBestDeal
          ? '25'
          : item.antiTroll.status === 'suspected_troll'
          ? '18'
          : '10';
      wrapper.appendChild(btn);

      const marker = new maplibregl.Marker({ element: wrapper, anchor: 'center' })
        .setLngLat([item.station.lng, item.station.lat])
        .addTo(map);

      markersRef.current.set(item.station.id, marker);
    }
  }, []);

  /**
   * GPU-accelerated GeoJSON clusters strictly visible BELOW zoom 10 (never overlapping city pills!).
   * Hidden automatically when an active highway route is displayed.
   */
  const syncClusterLayers = useCallback((map: maplibregl.Map) => {
    if (mapRef.current !== map) return;
    const routeActive = Boolean(activeRouteRef.current);
    const geojson = routeActive
      ? { type: 'FeatureCollection' as const, features: [] }
      : toStationsGeoJson(stationsRef.current);

    const existing = map.getSource(CLUSTER_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      try {
        existing.setData(geojson);
      } catch {
        // Map style/worker tore down mid-update
      }
      return;
    }

    map.addSource(CLUSTER_SOURCE_ID, {
      type: 'geojson',
      data: geojson,
      cluster: true,
      clusterMaxZoom: CLUSTER_MAX_ZOOM,
      clusterRadius: 52,
      clusterProperties: {
        minPrice: ['min', ['get', 'minPrice']],
      },
    });

    const isDark = themeRef.current === 'dark' || layerModeRef.current === 'satellite';

    map.addLayer({
      id: CLUSTER_CIRCLE_LAYER,
      type: 'circle',
      source: CLUSTER_SOURCE_ID,
      maxzoom: PILL_MIN_ZOOM,
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': [
          'step',
          ['get', 'point_count'],
          isDark ? 'rgba(22, 27, 36, 0.92)' : 'rgba(255, 255, 255, 0.94)',
          30,
          isDark ? 'rgba(30, 38, 52, 0.95)' : 'rgba(244, 245, 247, 0.96)',
          80,
          '#FF6B1A',
        ],
        'circle-radius': [
          'case',
          ['<', ['coalesce', ['get', 'minPrice'], 999], 50],
          ['step', ['get', 'point_count'], 22, 25, 25, 80, 28],
          ['step', ['get', 'point_count'], 15, 25, 19, 80, 23],
        ],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': [
          'step',
          ['get', 'point_count'],
          isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(17, 19, 22, 0.20)',
          80,
          '#FFFFFF',
        ],
      },
    });

    map.addLayer({
      id: CLUSTER_COUNT_LAYER,
      type: 'symbol',
      source: CLUSTER_SOURCE_ID,
      maxzoom: PILL_MIN_ZOOM,
      filter: ['has', 'point_count'],
      layout: {
        'text-field': [
          'case',
          ['<', ['coalesce', ['get', 'minPrice'], 999], 50],
          [
            'concat',
            ['number-format', ['get', 'minPrice'], { 'min-fraction-digits': 3, 'max-fraction-digits': 3 }],
            '\n(',
            ['get', 'point_count_abbreviated'],
            ')',
          ],
          ['get', 'point_count_abbreviated'],
        ],
        'text-font': ['Noto Sans Bold'],
        'text-size': 11,
      },
      paint: {
        'text-color': [
          'step',
          ['get', 'point_count'],
          isDark ? '#F3F4F6' : '#111316',
          80,
          '#FFFFFF',
        ],
      },
    });

    // Subtle secondary dots for stations when zoomed in (clickable to open inspector!)
    map.addLayer({
      id: UNCLUSTERED_DOT_LAYER,
      type: 'circle',
      source: CLUSTER_SOURCE_ID,
      minzoom: PILL_MIN_ZOOM,
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': ['get', 'brandColor'],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3.5, 14, 5.5],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': isDark ? '#11151E' : '#FFFFFF',
        'circle-opacity': 0.88,
      },
    });
  }, []);

  /**
   * Highlights the selected station's exact building/canopy footprint with a crisp BensaTutka Amber
   * border across 2D Vector, 3D Tilted Extrusions, and Satellite imagery.
   */
  const ensureSelectedBuildingLayers = useCallback((map: maplibregl.Map, use3DExtrusion: boolean) => {
    // Runs on every idle event: replacing layers that are already right would redraw the map for ever
    const want3D = use3DExtrusion && layerModeRef.current === 'standard';
    const has3D = Boolean(map.getLayer(SELECTED_BUILDING_3D_LAYER));
    if (map.getLayer(SELECTED_BUILDING_OUTLINE_LAYER) && has3D === want3D) return;

    const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };
    if (!map.getSource(SELECTED_BUILDING_SOURCE_ID)) {
      map.addSource(SELECTED_BUILDING_SOURCE_ID, {
        type: 'geojson',
        data: empty,
      });
    }

    const style = map.getStyle();
    const beforeLayerId =
      (map.getLayer('satellite-labels') ? 'satellite-labels' : undefined) ??
      (map.getLayer(UNCLUSTERED_DOT_LAYER) ? UNCLUSTERED_DOT_LAYER : undefined) ??
      style?.layers?.find((l) => l.type === 'symbol' && l.layout && 'text-field' in l.layout)?.id;

    const isDarkOrSat = themeRef.current === 'dark' || layerModeRef.current === 'satellite';

    if (!map.getLayer(SELECTED_BUILDING_FILL_LAYER)) {
      map.addLayer(
        {
          id: SELECTED_BUILDING_FILL_LAYER,
          type: 'fill',
          source: SELECTED_BUILDING_SOURCE_ID,
          minzoom: BUILDING_HIGHLIGHT_MIN_ZOOM,
          paint: {
            'fill-color': '#FF6B1A',
            'fill-opacity': [
              'case',
              ['boolean', ['get', 'isFallback'], false],
              isDarkOrSat ? 0.11 : 0.09,
              isDarkOrSat ? 0.18 : 0.14,
            ],
          },
        },
        beforeLayerId
      );
    }

    if (!map.getLayer(SELECTED_BUILDING_GLOW_LAYER)) {
      map.addLayer(
        {
          id: SELECTED_BUILDING_GLOW_LAYER,
          type: 'line',
          source: SELECTED_BUILDING_SOURCE_ID,
          minzoom: BUILDING_HIGHLIGHT_MIN_ZOOM,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#FF6B1A',
            'line-width': ['interpolate', ['linear'], ['zoom'], 13.5, 5, 16, 8.5, 18, 11],
            'line-blur': 4.5,
            'line-opacity': isDarkOrSat ? 0.5 : 0.38,
          },
        },
        beforeLayerId
      );
    }

    if (!map.getLayer(SELECTED_BUILDING_OUTLINE_LAYER)) {
      map.addLayer(
        {
          id: SELECTED_BUILDING_OUTLINE_LAYER,
          type: 'line',
          source: SELECTED_BUILDING_SOURCE_ID,
          minzoom: BUILDING_HIGHLIGHT_MIN_ZOOM,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#FF7E33',
            'line-width': ['interpolate', ['linear'], ['zoom'], 13.5, 2.0, 16, 3.0, 18, 3.8],
            'line-opacity': 0.98,
          },
        },
        beforeLayerId
      );
    }

    if (has3D && !want3D) {
      map.removeLayer(SELECTED_BUILDING_3D_LAYER);
    }
    if (want3D && !has3D) {
      try {
        map.addLayer(
          {
            id: SELECTED_BUILDING_3D_LAYER,
            type: 'fill-extrusion',
            source: SELECTED_BUILDING_SOURCE_ID,
            minzoom: BUILDING_HIGHLIGHT_MIN_ZOOM,
            filter: ['!', ['boolean', ['get', 'isFallback'], false]],
            paint: {
              'fill-extrusion-color': '#FF6B1A',
              'fill-extrusion-height': ['+', ['coalesce', ['get', 'render_height'], 6], 0.35],
              'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
              'fill-extrusion-opacity': themeRef.current === 'dark' ? 0.34 : 0.28,
            },
          },
          beforeLayerId
        );
      } catch {
        // Skip if style not ready
      }
    }
  }, []);

  const syncSelectedBuildingHighlight = useCallback(
    (map: maplibregl.Map, force = false) => {
      if (!styleReadyRef.current) return;
      try {
        ensureSelectedBuildingLayers(map, is3DRef.current);
      } catch {
        return;
      }

      const source = map.getSource(SELECTED_BUILDING_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!source) return;

      const selectedId = selectedIdRef.current;
      const zoom = map.getZoom();
      if (!selectedId || zoom < BUILDING_HIGHLIGHT_MIN_ZOOM) {
        if (force || lastHighlightSigRef.current !== 'empty') {
          lastHighlightSigRef.current = 'empty';
          source.setData({ type: 'FeatureCollection', features: [] });
        }
        return;
      }

      const target = stationsRef.current.find((s) => s.station.id === selectedId);
      if (!target) {
        if (force || lastHighlightSigRef.current !== 'empty') {
          lastHighlightSigRef.current = 'empty';
          source.setData({ type: 'FeatureCollection', features: [] });
        }
        return;
      }

      let candidates: Array<{ geometry: GeoJSON.Geometry; properties?: Record<string, unknown> | null }> = [];
      if (map.getSource('openmaptiles')) {
        try {
          candidates = map.querySourceFeatures('openmaptiles', {
            sourceLayer: 'building',
          }) as unknown as typeof candidates;
        } catch {
          candidates = [];
        }
      }

      // Fallback to rendered building layers near the station screen point if source cache query was empty
      if (candidates.length === 0) {
        const buildingLayers = ['building', BUILDINGS_3D_LAYER, 'bt-sat-building-probe'].filter((id) =>
          Boolean(map.getLayer(id))
        );
        if (buildingLayers.length > 0) {
          try {
            const pt = map.project([target.station.lng, target.station.lat]);
            const pad = 90;
            candidates = map.queryRenderedFeatures(
              [
                [pt.x - pad, pt.y - pad],
                [pt.x + pad, pt.y + pad],
              ],
              { layers: buildingLayers }
            ) as unknown as typeof candidates;
          } catch {
            candidates = [];
          }
        }
      }

      const geojson = buildSelectedStationHighlightGeoJson(candidates, target.station);
      const isFallback = Boolean(geojson.features[0]?.properties?.isFallback);
      const sig = `${selectedId}:${geojson.features.length}:${isFallback ? 'fb' : 'real'}:${is3DRef.current ? '3d' : '2d'}`;
      if (force || sig !== lastHighlightSigRef.current) {
        lastHighlightSigRef.current = sig;
        try {
          if (mapRef.current === map) source.setData(geojson);
        } catch {
          // Map tore down mid-update
        }
      }
    },
    [ensureSelectedBuildingLayers]
  );

  const drawRouteOnMap = useCallback((map: maplibregl.Map, route: ActiveRoute | null) => {
    const sourceId = 'bt-route-source';
    const glowId = 'bt-route-glow';
    const casingId = 'bt-route-casing';
    const lineId = 'bt-route-line';

    routeMarkersRef.current.forEach((m) => m.remove());
    routeMarkersRef.current = [];

    if (map.getLayer(lineId)) map.removeLayer(lineId);
    if (map.getLayer(casingId)) map.removeLayer(casingId);
    if (map.getLayer(glowId)) map.removeLayer(glowId);
    if (map.getSource(sourceId)) map.removeSource(sourceId);

    if (!route || route.coordinates.length < 2) return;

    map.addSource(sourceId, {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: route.coordinates,
        },
      },
    });

    map.addLayer({
      id: glowId,
      type: 'line',
      source: sourceId,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#FF6B1A',
        'line-width': 14,
        'line-blur': 8,
        'line-opacity': 0.25,
      },
    });

    map.addLayer({
      id: casingId,
      type: 'line',
      source: sourceId,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': themeRef.current === 'dark' ? '#0B0E14' : '#FFFFFF',
        'line-width': 8.5,
        'line-opacity': 0.92,
      },
    });

    map.addLayer({
      id: lineId,
      type: 'line',
      source: sourceId,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#FF6B1A',
        'line-width': 4.5,
        'line-opacity': 1,
      },
    });

    for (const [label, hub] of [['A', route.from], ['B', route.to]] as const) {
      const wrapper = document.createElement('div');
      // Above ordinary price pills, below the best deal and the selected station
      wrapper.style.zIndex = '20';
      wrapper.style.pointerEvents = 'none';
      wrapper.appendChild(createRouteEndpoint(label));
      routeMarkersRef.current.push(
        new maplibregl.Marker({ element: wrapper }).setLngLat([hub.lng, hub.lat]).addTo(map)
      );
    }
  }, []);

  /**
   * Tiles can hang without ever failing (blocked host, stalled connection). If no basemap tile
   * arrives, the lightweight map takes over instead of leaving the area blank.
   */
  const armWatchdog = useCallback(() => {
    watchdogRef.current?.dispose();
    watchdogRef.current = createBasemapWatchdog({
      patienceMs: BASEMAP_PATIENCE_MS,
      maxTileErrors: BASEMAP_MAX_TILE_ERRORS,
      isCounting: () => canLoadTiles(containerRef.current),
      onFail: () => onUnavailableRef.current('tiles-blocked'),
    });
  }, []);

  // Create the map once, where the other map engine left off if there was one
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const start = memory.current.view;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: mapLayerMode === 'satellite' ? buildSatelliteStyle() : STYLE_URLS[resolvedTheme],
        center: start ? [start.lng, start.lat] : [userLocation.lng, userLocation.lat],
        zoom: start?.zoom ?? initialZoom ?? 11.4,
        minZoom: 4.5,
        maxZoom: 18,
        attributionControl: false,
        locale: fi ? FINNISH_CONTROL_TEXTS : undefined,
      });
    } catch {
      onUnavailableRef.current('init-failed');
      return;
    }

    let alive = true;
    mapRef.current = map;
    // The start place belongs into the middle of what can be seen, not of the whole map
    if (isCovered(coverRef.current)) map.setPadding(coverRef.current);
    currentStyleSigRef.current = `${mapLayerMode}:${resolvedTheme}`;
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');
    armWatchdog();

    const basemapSource = () => (layerModeRef.current === 'satellite' ? 'esri-satellite' : 'openmaptiles');
    const isBasemap = (sourceId: string | undefined) => sourceId === basemapSource();

    const hasGaps = () =>
      container.clientWidth > 0 &&
      map.getSource(basemapSource()) !== undefined &&
      !map.isSourceLoaded(basemapSource());

    const gapWatch = createGapWatch({
      patienceMs: BASEMAP_PATIENCE_MS,
      isWaiting: () => canLoadTiles(container) && hasGaps(),
      // Half a map is better than an empty one: in a tunnel, or when the other server stalls too,
      // this one stays. The lightweight map takes over once every image it needs has arrived.
      onStuck: async () => {
        const { lat, lng } = map.getCenter();
        const images = rasterTilesInView(
          RASTER_TILES[layerModeRef.current],
          { lat, lng, zoom: map.getZoom() },
          { width: container.clientWidth, height: container.clientHeight }
        );
        if ((await allLoad(images, LIGHTWEIGHT_TILES_TIMEOUT_MS)) && mapRef.current === map && hasGaps()) {
          onUnavailableRef.current('tiles-blocked');
        }
      },
    });

    map.on('sourcedata', (e) => {
      if (!e.tile || !isBasemap(e.sourceId)) return;
      watchdogRef.current?.tileLoaded();
      gapWatch.tileLoaded();
    });
    map.on('error', (e) => {
      // MapLibre stops logging errors by itself once somebody listens
      console.error(e.error);
      const { sourceId, tile } = e as { sourceId?: string; tile?: unknown };
      if (tile) {
        if (isBasemap(sourceId)) watchdogRef.current?.tileFailed();
      } else if (!styleReadyRef.current || isBasemap(sourceId)) {
        watchdogRef.current?.styleFailed();
      }
    });

    let contextLostTimer: number | undefined;
    const canvas = map.getCanvas();
    const handleContextLost = () => {
      window.clearTimeout(contextLostTimer);
      // Mobile browsers often evict WebGL contexts while the map is hidden on another tab;
      // wait until the map is visible again instead of tearing down VectorMap prematurely.
      if (container.clientWidth === 0 || document.visibilityState !== 'visible') return;
      contextLostTimer = window.setTimeout(() => {
        if (alive && container.clientWidth > 0 && document.visibilityState === 'visible') {
          onUnavailableRef.current('init-failed');
        }
      }, 2500);
    };
    const handleContextRestored = () => window.clearTimeout(contextLostTimer);
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    // Not 'load': that waits for every visible tile, so a single hung request would hold back
    // stations, prices and routes for good.
    map.on('style.load', () => {
      if (!alive || mapRef.current !== map) return;
      styleReadyRef.current = true;
      lastHighlightSigRef.current = '';
      if (layerModeRef.current === 'standard') {
        applyNordicCartography(map, themeRef.current, is3DRef.current);
      }
      syncClusterLayers(map);
      drawRouteOnMap(map, activeRouteRef.current);
      syncViewportMarkers();
      syncSelectedBuildingHighlight(map, true);
      setMapReady(true);
    });

    map.on('moveend', () => {
      if (!alive || mapRef.current !== map) return;
      syncViewportMarkers();
      syncSelectedBuildingHighlight(map);
      const c = map.getCenter();
      const z = map.getZoom();
      memory.current.view = { lat: c.lat, lng: c.lng, zoom: z };
      onViewportMovedRef.current?.({ lat: c.lat, lng: c.lng, zoom: z });
    });

    map.on('sourcedata', (e) => {
      if (!alive || e.sourceId !== 'openmaptiles' || !selectedIdRef.current) return;
      if (buildingRafRef.current !== null) return;
      buildingRafRef.current = window.requestAnimationFrame(() => {
        buildingRafRef.current = null;
        if (!alive || mapRef.current !== map) return;
        syncSelectedBuildingHighlight(map);
      });
    });

    map.on('idle', () => {
      if (!alive || mapRef.current !== map) return;
      if (selectedIdRef.current) syncSelectedBuildingHighlight(map);
    });

    // Follows the collapsing side panel, and phones switching between list and map
    const ro = new ResizeObserver(() => {
      if (!alive || mapRef.current !== map) return;
      try {
        map.resize();
      } catch {
        return;
      }
      moves.flush();
    });
    ro.observe(container);

    // Clicking a cluster smoothly zooms past PILL_MIN_ZOOM right into price pills
    map.on('click', CLUSTER_CIRCLE_LAYER, async (e) => {
      if (!alive || mapRef.current !== map) return;
      const features = map.queryRenderedFeatures(e.point, { layers: [CLUSTER_CIRCLE_LAYER] });
      const clusterId = features[0]?.properties?.cluster_id;
      if (clusterId === undefined) return;
      const source = map.getSource(CLUSTER_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (!source) return;
      try {
        const zoom = await source.getClusterExpansionZoom(clusterId);
        if (!alive || mapRef.current !== map) return;
        const geom = features[0].geometry as Point;
        map.easeTo({
          center: geom.coordinates as [number, number],
          zoom: Math.max(zoom, 11.2),
          duration: 550,
        });
      } catch {
        // The clusters were rebuilt in the meantime
      }
    });

    map.on('click', UNCLUSTERED_DOT_LAYER, (e) => {
      const features = map.queryRenderedFeatures(e.point, { layers: [UNCLUSTERED_DOT_LAYER] });
      const id = features[0]?.properties?.id as string | undefined;
      if (id) onSelectRef.current(id);
    });

    for (const layerId of [CLUSTER_CIRCLE_LAYER, UNCLUSTERED_DOT_LAYER]) {
      map.on('mouseenter', layerId, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layerId, () => {
        map.getCanvas().style.cursor = '';
      });
    }

    return () => {
      alive = false;
      mapRef.current = null;
      watchdogRef.current?.dispose();
      gapWatch.dispose();
      window.clearTimeout(contextLostTimer);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      if (buildingRafRef.current !== null) {
        window.cancelAnimationFrame(buildingRafRef.current);
        buildingRafRef.current = null;
      }
      ro.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      routeMarkersRef.current.forEach((m) => m.remove());
      routeMarkersRef.current = [];
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      styleReadyRef.current = false;
      try {
        map.remove();
      } catch {
        // Ignore teardown race when WebGL/workers already stopped
      }
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap when theme or standard/satellite layer changes
  useEffect(() => {
    const map = mapRef.current;
    const nextSig = `${mapLayerMode}:${resolvedTheme}`;
    if (!map || !mapReady || currentStyleSigRef.current === nextSig) return;

    const abort = new AbortController();
    armWatchdog();
    loadStyle(mapLayerMode, resolvedTheme, abort.signal).then(
      (style) => {
        if (abort.signal.aborted || mapRef.current !== map) return;
        currentStyleSigRef.current = nextSig;
        styleReadyRef.current = false;
        armWatchdog();
        // A full rebuild always ends in style.load, which puts the stations and the route back
        try {
          map.setStyle(style, { diff: false });
        } catch {
          // Ignore teardown race
        }
      },
      () => {
        if (!abort.signal.aborted) watchdogRef.current?.styleFailed();
      }
    );
    return () => {
      abort.abort();
      watchdogRef.current?.dispose();
    };
  }, [mapLayerMode, resolvedTheme, mapReady, armWatchdog]);

  // Smoothly toggle 3D driving tilt + building extrusions
  const handleToggle3D = () => {
    const map = mapRef.current;
    const next = !is3D;
    setIs3D(next);
    if (!map) return;

    map.easeTo({
      pitch: next ? 50 : 0,
      bearing: next ? -12 : 0,
      zoom: next ? Math.max(map.getZoom(), 13.8) : map.getZoom(),
      duration: 600,
    });

    if (styleReadyRef.current) {
      if (mapLayerMode === 'standard') {
        applyNordicCartography(map, resolvedTheme, next);
      }
      is3DRef.current = next;
      ensureSelectedBuildingLayers(map, next);
      syncSelectedBuildingHighlight(map, true);
    }
  };

  // Give the map its full size back when the station panel closes. Only then: every camera call
  // stops the one before it, so doing this on each update would cancel moves still under way.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || selectedStationId) return;
    const { right, bottom } = map.getPadding();
    const now = coverRef.current;
    if (right === now.right && (bottom ?? 0) <= now.bottom) return;
    map.easeTo({ padding: now, duration: 300 });
  }, [selectedStationId]);

  // Go to a requested place, keeping it clear of the station panel
  useEffect(() => {
    if (!focusTarget || memory.current.focusTs === focusTarget.ts) return;
    moves.run(() => {
      const map = mapRef.current;
      if (!map) return;
      memory.current.focusTs = focusTarget.ts;
      const zoom = focusTarget.zoom
        ? focusTarget.preserveCloserZoom
          ? Math.max(map.getZoom(), focusTarget.zoom)
          : focusTarget.zoom
        : Math.max(map.getZoom(), 12.2);
      const { top, right, bottom, left } = coverRef.current;
      const camera = {
        center: [focusTarget.lng, focusTarget.lat] as [number, number],
        zoom,
        padding: { top, right, bottom, left },
      };
      // Nothing is drawn before the first style, so an animation would not advance
      if (styleReadyRef.current) map.flyTo({ ...camera, duration: 650, essential: true });
      else map.jumpTo(camera);
    });
  }, [focusTarget, memory, moves]);

  // User position marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!showUserLocation) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
    } else if (!userMarkerRef.current) {
      const wrapper = document.createElement('div');
      const el = document.createElement('div');
      el.className = 'bt-user-dot';
      wrapper.appendChild(el);
      userMarkerRef.current = new maplibregl.Marker({ element: wrapper })
        .setLngLat([userLocation.lng, userLocation.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat]);
    }
  }, [userLocation, showUserLocation]);

  // Station dots and clusters (hidden while a route is shown)
  useEffect(() => {
    const map = mapRef.current;
    if (map && styleReadyRef.current) syncClusterLayers(map);
  }, [stations, activeRoute, syncClusterLayers]);

  // Active highway route: draw it, and show all of it once
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (styleReadyRef.current) drawRouteOnMap(map, activeRoute);
    if (!activeRoute || activeRoute.coordinates.length < 2) {
      memory.current.fittedRoute = null;
      return;
    }
    if (memory.current.fittedRoute === activeRoute.coordinates) return;
    moves.run(() => {
      if (mapRef.current !== map) return;
      memory.current.fittedRoute = activeRoute.coordinates;
      map.setPadding(coverRef.current);
      const bounds = new maplibregl.LngLatBounds();
      activeRoute.coordinates.forEach((coord) => bounds.extend(coord));
      map.fitBounds(bounds, {
        padding: coverRef.current.bottom > 0 ? 32 : { top: 80, bottom: 90, left: 60, right: 60 },
        ...(styleReadyRef.current ? { duration: 750 } : { linear: true, animate: false }),
      });
    });
  }, [activeRoute, memory, moves, drawRouteOnMap]);

  // Price pills
  useEffect(() => {
    syncViewportMarkers();
  }, [
    stations,
    levels,
    selectedStationId,
    hoveredStationId,
    hideSuspiciousPrices,
    activeRoute,
    lang,
    syncViewportMarkers,
  ]);

  // Outline of the selected station's building
  useEffect(() => {
    const map = mapRef.current;
    if (map) syncSelectedBuildingHighlight(map, true);
  }, [stations, selectedStationId, syncSelectedBuildingHighlight]);

  const satellite = mapLayerMode === 'satellite';
  const layerLabel = satellite
    ? fi
      ? 'Karttanäkymä'
      : 'Street map'
    : fi
    ? 'Satelliittinäkymä'
    : 'Satellite view';
  const tiltLabel = is3D
    ? fi
      ? 'Näytä kartta suoraan ylhäältä'
      : '2D top-down view'
    : fi
    ? 'Kallista kartta ja näytä rakennukset 3D:nä'
    : '3D buildings and tilt';
  const gpsLabel = fi ? 'Keskitä omaan sijaintiin' : 'Center on my location';

  return (
    <div
      className={`relative isolate w-full h-full overflow-hidden bg-[var(--bg-canvas)] ${
        resolvedTheme === 'dark' ? 'bt-map--dark' : ''
      }`}
      style={coverStyle(cover)}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Sleek Apple-Maps Stacked Right-Edge Controls (Map/Satellite · 2D/3D · GPS) */}
      <div
        className="bt-map-controls absolute z-10 flex flex-col rounded-xl overflow-hidden bg-[var(--bg-surface)] wide:bg-[var(--bg-surface)]/92 wide:backdrop-blur-md border border-[var(--border-strong)] shadow-[var(--shadow-md)] divide-y divide-[var(--border-subtle)]"
      >
        <button
          type="button"
          onClick={() => onChangeMapLayerMode(satellite ? 'standard' : 'satellite')}
          aria-pressed={satellite}
          aria-label={layerLabel}
          title={layerLabel}
          className={`w-11 h-11 wide:w-10 wide:h-10 inline-flex items-center justify-center transition-colors cursor-pointer ${
            satellite
              ? 'text-[var(--accent-text)] bg-[var(--accent-primary-soft)]'
              : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
          }`}
        >
          {satellite ? (
            <MapTrifold size={19} weight="duotone" />
          ) : (
            <GlobeHemisphereWest size={19} weight="regular" />
          )}
        </button>

        <button
          type="button"
          onClick={handleToggle3D}
          aria-pressed={is3D}
          aria-label={tiltLabel}
          title={tiltLabel}
          className={`w-11 h-11 wide:w-10 wide:h-10 inline-flex items-center justify-center text-xs font-bold font-telemetry transition-colors cursor-pointer ${
            is3D
              ? 'text-[var(--accent-text)] bg-[var(--accent-primary-soft)]'
              : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
          }`}
        >
          {is3D ? '2D' : '3D'}
        </button>

        <button
          type="button"
          onClick={onRequestGps}
          aria-label={gpsLabel}
          title={gpsLabel}
          className="hidden wide:inline-flex w-10 h-10 items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
        >
          <Crosshair size={19} weight="regular" />
        </button>
      </div>
    </div>
  );
};
