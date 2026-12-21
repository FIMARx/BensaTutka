import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Compass, Crosshair, GlobeHemisphereWest, MapTrifold } from '@phosphor-icons/react';
import {
  BRAND_COLORS,
  type ActiveRoute,
  type EvaluatedStation,
} from '../types/fuel';
import { buildSelectedStationHighlightGeoJson } from '../engine/buildingHighlight';
import { BRAND_LOGO_MAP } from './BrandIcons';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

export type MapLayerMode = 'standard' | 'satellite';

interface FuelMapProps {
  stations: EvaluatedStation[];
  selectedStationId: string | null;
  hoveredStationId?: string | null;
  onSelectStation: (id: string) => void;
  userLocation: { lat: number; lng: number };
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
  onMapViewportMoved?: (center: { lat: number; lng: number }) => void;
  hideSuspiciousPrices?: boolean;
}

const STYLE_URLS: Record<'dark' | 'light', string> = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/liberty',
};

function buildSatelliteStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      'esri-satellite': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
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
const CLUSTER_MAX_ZOOM = 9.8;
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
        isBest: item.isBestDeal ? 1 : 0,
      },
      geometry: {
        type: 'Point',
        coordinates: [item.station.lng, item.station.lat],
      },
    })),
  };
}

export const FuelMap: React.FC<FuelMapProps> = ({
  stations,
  selectedStationId,
  hoveredStationId = null,
  onSelectStation,
  userLocation,
  focusTarget,
  activeRoute,
  resolvedTheme,
  mapLayerMode,
  onChangeMapLayerMode,
  onRequestGps,
  onMapViewportMoved,
  hideSuspiciousPrices = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const routeMarkersRef = useRef<maplibregl.Marker[]>([]);

  const [is3D, setIs3D] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const stationsRef = useRef<EvaluatedStation[]>(stations);
  const selectedIdRef = useRef<string | null>(selectedStationId);
  const hoveredIdRef = useRef<string | null>(hoveredStationId);
  const activeRouteRef = useRef<ActiveRoute | null>(activeRoute);
  const themeRef = useRef<'dark' | 'light'>(resolvedTheme);
  const layerModeRef = useRef<MapLayerMode>(mapLayerMode);
  const is3DRef = useRef<boolean>(is3D);
  const hideSuspiciousRef = useRef<boolean>(hideSuspiciousPrices);
  const currentStyleSigRef = useRef<string>(`${mapLayerMode}:${resolvedTheme}`);
  const onSelectRef = useRef(onSelectStation);
  const onViewportMovedRef = useRef(onMapViewportMoved);
  const buildingRafRef = useRef<number | null>(null);
  const lastHighlightSigRef = useRef<string>('');

  stationsRef.current = stations;
  selectedIdRef.current = selectedStationId;
  hoveredIdRef.current = hoveredStationId;
  activeRouteRef.current = activeRoute;
  themeRef.current = resolvedTheme;
  layerModeRef.current = mapLayerMode;
  is3DRef.current = is3D;
  hideSuspiciousRef.current = hideSuspiciousPrices;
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
      const minSpacingDeg = zoom >= 13 ? 0.004 : zoom >= 11.5 ? 0.012 : 0.028;
      for (const item of visibleCandidates) {
        if (chosen.length >= maxViewportPins + pinnedAlways.length) break;
        if (chosenIds.has(item.station.id)) continue;

        const overlaps = chosen.some(
          (c) =>
            Math.abs(c.station.lat - item.station.lat) < minSpacingDeg &&
            Math.abs(c.station.lng - item.station.lng) < minSpacingDeg * 2.1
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
      const btn = document.createElement('button');
      btn.type = 'button';

      const classes = ['bt-pin'];
      if (item.hasPrice && item.antiTroll.status === 'suspected_troll') {
        classes.push('bt-pin--troll');
      } else if (item.isBestDeal) {
        classes.push('bt-pin--best');
      }
      if (item.station.id === selectedId) {
        classes.push('bt-pin--selected');
      } else if (item.station.id === hoveredId) {
        classes.push('bt-pin--hovered');
      }
      btn.className = classes.join(' ');
      btn.setAttribute(
        'aria-label',
        item.hasPrice
          ? `${item.station.name}, ${item.effectivePrice.toFixed(3)} euros per liter${
              item.antiTroll.status === 'suspected_troll' ? ', suspicious price' : ''
            }`
          : `${item.station.name}, no price reported yet`
      );

      const logoInfo = BRAND_LOGO_MAP[item.station.brand];
      const logoWrap = document.createElement('span');
      logoWrap.className = 'bt-pin__logo';
      logoWrap.style.backgroundColor = logoInfo.bg ?? '#FFFFFF';

      const logoImg = document.createElement('img');
      logoImg.src = logoInfo.src;
      logoImg.alt = '';
      logoImg.decoding = 'async';
      logoWrap.appendChild(logoImg);

      const priceSpan = document.createElement('span');
      if (!item.hasPrice) {
        priceSpan.textContent = '—';
        priceSpan.style.opacity = '0.55';
      } else {
        priceSpan.textContent =
          item.antiTroll.status === 'suspected_troll'
            ? hideSuspiciousRef.current
              ? '?'
              : `! ${item.pumpPrice.toFixed(3)}`
            : item.effectivePrice.toFixed(3);
      }

      btn.appendChild(logoWrap);
      btn.appendChild(priceSpan);

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectRef.current(item.station.id);
      });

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
    const routeActive = Boolean(activeRouteRef.current);
    const geojson = routeActive
      ? { type: 'FeatureCollection' as const, features: [] }
      : toStationsGeoJson(stationsRef.current);

    const existing = map.getSource(CLUSTER_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(geojson);
      return;
    }

    map.addSource(CLUSTER_SOURCE_ID, {
      type: 'geojson',
      data: geojson,
      cluster: true,
      clusterMaxZoom: CLUSTER_MAX_ZOOM,
      clusterRadius: 52,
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
        'circle-radius': ['step', ['get', 'point_count'], 15, 25, 19, 80, 23],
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
        'text-field': '{point_count_abbreviated}',
        'text-font': ['Noto Sans Bold'],
        'text-size': 11.5,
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

    if (map.getLayer(SELECTED_BUILDING_3D_LAYER)) {
      map.removeLayer(SELECTED_BUILDING_3D_LAYER);
    }
    if (use3DExtrusion && layerModeRef.current === 'standard') {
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
      if (!map.getStyle()) return;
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
        source.setData(geojson);
      }
    },
    [ensureSelectedBuildingLayers]
  );

  const drawRouteOnMap = useCallback((map: maplibregl.Map, route: ActiveRoute | null, fit: boolean) => {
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

    const endpoints: Array<{ label: string; coord: [number, number]; bg: string }> = [
      { label: 'A', coord: [route.from.lng, route.from.lat], bg: '#181B1F' },
      { label: 'B', coord: [route.to.lng, route.to.lat], bg: '#FF6B1A' },
    ];
    for (const ep of endpoints) {
      const wrapper = document.createElement('div');
      const el = document.createElement('div');
      el.textContent = ep.label;
      el.style.cssText = `
        width: 24px; height: 24px; border-radius: 999px;
        background: ${ep.bg}; color: #fff; font-weight: 800; font-size: 12px;
        display: flex; align-items: center; justify-content: center;
        border: 2.5px solid #fff; box-shadow: 0 4px 12px rgba(0,0,0,0.45);
      `;
      wrapper.appendChild(el);
      const m = new maplibregl.Marker({ element: wrapper }).setLngLat(ep.coord).addTo(map);
      routeMarkersRef.current.push(m);
    }

    if (fit) {
      const bounds = new maplibregl.LngLatBounds();
      route.coordinates.forEach((coord) => bounds.extend(coord));
      map.fitBounds(bounds, {
        padding: { top: 80, bottom: 90, left: 60, right: 60 },
        duration: 750,
      });
    }
  }, []);

  const getActiveStyle = (mode: MapLayerMode, theme: 'dark' | 'light') =>
    mode === 'satellite' ? buildSatelliteStyle() : STYLE_URLS[theme];

  // Initialize MapLibre
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    try {
      const map = new maplibregl.Map({
        container: containerRef.current,
        style: getActiveStyle(mapLayerMode, resolvedTheme),
        center: [userLocation.lng, userLocation.lat],
        zoom: 11.4,
        minZoom: 4.5,
        maxZoom: 18,
        attributionControl: { compact: true },
      });

      currentStyleSigRef.current = `${mapLayerMode}:${resolvedTheme}`;
      map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');

      const attachAll = () => {
        lastHighlightSigRef.current = '';
        if (layerModeRef.current === 'standard') {
          applyNordicCartography(map, themeRef.current, is3DRef.current);
        }
        syncClusterLayers(map);
        ensureSelectedBuildingLayers(map, is3DRef.current);
        if (activeRouteRef.current) {
          drawRouteOnMap(map, activeRouteRef.current, false);
        }
        syncViewportMarkers();
        syncSelectedBuildingHighlight(map, true);
      };

      map.on('load', () => {
        setMapReady(true);
        attachAll();
      });

      map.on('style.load', () => {
        attachAll();
      });

      map.on('moveend', () => {
        syncViewportMarkers();
        syncSelectedBuildingHighlight(map);
        const c = map.getCenter();
        onViewportMovedRef.current?.({ lat: c.lat, lng: c.lng });
      });

      map.on('sourcedata', (e) => {
        if (e.sourceId !== 'openmaptiles' || !selectedIdRef.current) return;
        if (buildingRafRef.current !== null) return;
        buildingRafRef.current = window.requestAnimationFrame(() => {
          buildingRafRef.current = null;
          syncSelectedBuildingHighlight(map);
        });
      });

      map.on('idle', () => {
        if (selectedIdRef.current) {
          syncSelectedBuildingHighlight(map);
        }
      });

      // Automatically resize WebGL map smoothly when the left panel collapses/expands
      const ro = new ResizeObserver(() => {
        map.resize();
      });
      if (containerRef.current) {
        ro.observe(containerRef.current);
      }

      // Clicking a cluster smoothly zooms past PILL_MIN_ZOOM right into price pills
      map.on('click', CLUSTER_CIRCLE_LAYER, async (e) => {
        const features = map.queryRenderedFeatures(e.point, { layers: [CLUSTER_CIRCLE_LAYER] });
        const clusterId = features[0]?.properties?.cluster_id;
        if (clusterId === undefined) return;
        const source = map.getSource(CLUSTER_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (!source) return;
        try {
          const zoom = await source.getClusterExpansionZoom(clusterId);
          const geom = features[0].geometry as Point;
          map.easeTo({
            center: geom.coordinates as [number, number],
            zoom: Math.max(zoom, 11.2),
            duration: 550,
          });
        } catch {
          // ignore
        }
      });

      map.on('click', UNCLUSTERED_DOT_LAYER, (e) => {
        const features = map.queryRenderedFeatures(e.point, { layers: [UNCLUSTERED_DOT_LAYER] });
        const id = features[0]?.properties?.id as string | undefined;
        if (id) onSelectRef.current(id);
      });

      map.on('mouseenter', CLUSTER_CIRCLE_LAYER, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', CLUSTER_CIRCLE_LAYER, () => {
        map.getCanvas().style.cursor = '';
      });
      map.on('mouseenter', UNCLUSTERED_DOT_LAYER, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', UNCLUSTERED_DOT_LAYER, () => {
        map.getCanvas().style.cursor = '';
      });

      mapRef.current = map;

      return () => {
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
        map.remove();
        mapRef.current = null;
        setMapReady(false);
      };
    } catch {
      setMapError('WebGL is unavailable in this browser session. Use the station list alongside.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap when theme or standard/satellite layer changes
  useEffect(() => {
    const map = mapRef.current;
    const nextSig = `${mapLayerMode}:${resolvedTheme}`;
    if (!map || !mapReady || currentStyleSigRef.current === nextSig) return;
    currentStyleSigRef.current = nextSig;
    map.setStyle(getActiveStyle(mapLayerMode, resolvedTheme));
  }, [mapLayerMode, resolvedTheme, mapReady]);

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

    if (map.getStyle()) {
      if (mapLayerMode === 'standard') {
        applyNordicCartography(map, resolvedTheme, next);
      }
      is3DRef.current = next;
      ensureSelectedBuildingLayers(map, next);
      syncSelectedBuildingHighlight(map, true);
    }
  };

  // Smooth flyTo target
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    const targetZoom = focusTarget.zoom
      ? focusTarget.preserveCloserZoom
        ? Math.max(map.getZoom(), focusTarget.zoom)
        : focusTarget.zoom
      : Math.max(map.getZoom(), 12.2);
    const hasDesktopInspector = Boolean(selectedIdRef.current) && window.innerWidth >= 768;
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: targetZoom,
      padding: hasDesktopInspector
        ? { top: 24, bottom: 24, left: 24, right: 380 }
        : { top: 0, bottom: 0, left: 0, right: 0 },
      duration: 650,
      essential: true,
    });
  }, [focusTarget]);

  // User position marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!userMarkerRef.current) {
      const wrapper = document.createElement('div');
      const el = document.createElement('div');
      el.className = 'bt-user-dot';
      el.title = 'Your current location';
      wrapper.appendChild(el);
      userMarkerRef.current = new maplibregl.Marker({ element: wrapper })
        .setLngLat([userLocation.lng, userLocation.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat]);
    }
  }, [userLocation]);

  // Active highway route line
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (map.isStyleLoaded()) {
      syncClusterLayers(map);
      drawRouteOnMap(map, activeRoute, true);
      syncViewportMarkers();
    } else {
      map.once('style.load', () => {
        syncClusterLayers(map);
        drawRouteOnMap(map, activeRoute, true);
        syncViewportMarkers();
      });
    }
  }, [activeRoute, mapReady, drawRouteOnMap, syncClusterLayers, syncViewportMarkers]);

  // Sync clusters + viewport pills + selected building highlight when stations, selection, or list hover update
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getStyle()) {
      if (map.isStyleLoaded()) {
        syncClusterLayers(map);
      }
      syncSelectedBuildingHighlight(map, true);
    }
    if (!selectedStationId) {
      map.easeTo({
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 300,
      });
    }
    syncViewportMarkers();
  }, [
    stations,
    selectedStationId,
    hoveredStationId,
    hideSuspiciousPrices,
    mapReady,
    syncClusterLayers,
    syncSelectedBuildingHighlight,
    syncViewportMarkers,
  ]);

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[var(--bg-canvas)] ${
        selectedStationId ? 'bt-map--inspector-open' : ''
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {mapError && (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-[var(--bg-canvas)]/95 z-20">
          <div className="max-w-sm text-center p-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <Compass size={32} className="mx-auto mb-2 text-[var(--accent-primary)]" />
            <p className="font-semibold text-[var(--text-primary)]">Map fallback active</p>
            <p className="text-sm text-[var(--text-secondary)] mt-1">{mapError}</p>
          </div>
        </div>
      )}

      {/* Sleek Apple-Maps Stacked Right-Edge Controls (Map/Satellite · 2D/3D · GPS) */}
      <div
        className={`absolute top-3.5 z-10 flex flex-col rounded-xl overflow-hidden bg-[var(--bg-surface)]/92 backdrop-blur-md border border-[var(--border-strong)] shadow-[var(--shadow-md)] divide-y divide-[var(--border-subtle)] transition-[right] duration-200 ${
          selectedStationId ? 'right-3.5 md:right-[394px]' : 'right-3.5'
        }`}
      >
        <button
          type="button"
          onClick={() =>
            onChangeMapLayerMode(mapLayerMode === 'standard' ? 'satellite' : 'standard')
          }
          aria-pressed={mapLayerMode === 'satellite'}
          aria-label={
            mapLayerMode === 'satellite' ? 'Switch to standard vector map' : 'Switch to satellite imagery'
          }
          title={mapLayerMode === 'satellite' ? 'Vector map' : 'Satellite view'}
          className={`w-10 h-10 inline-flex items-center justify-center transition-colors cursor-pointer ${
            mapLayerMode === 'satellite'
              ? 'text-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
              : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
          }`}
        >
          {mapLayerMode === 'satellite' ? (
            <MapTrifold size={19} weight="duotone" />
          ) : (
            <GlobeHemisphereWest size={19} weight="regular" />
          )}
        </button>

        <button
          type="button"
          onClick={handleToggle3D}
          aria-pressed={is3D}
          aria-label={is3D ? 'Switch to 2D top-down view' : 'Switch to 3D tilted driving view'}
          title={is3D ? '2D top-down' : '3D buildings & tilt'}
          className={`w-10 h-10 inline-flex items-center justify-center text-[11px] font-bold font-telemetry transition-colors cursor-pointer ${
            is3D
              ? 'text-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
              : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
          }`}
        >
          {is3D ? '2D' : '3D'}
        </button>

        <button
          type="button"
          onClick={onRequestGps}
          aria-label="Center on my GPS location"
          title="Recenter on GPS"
          className="w-10 h-10 inline-flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
        >
          <Crosshair size={19} weight="regular" />
        </button>
      </div>
    </div>
  );
};
