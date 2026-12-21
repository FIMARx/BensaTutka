import { describe, expect, it } from 'vitest';
import {
  buildSelectedStationHighlightGeoJson,
  distPointToRingMeters,
  pointInRing,
} from './buildingHighlight';

function rectPoly(minLng: number, minLat: number, maxLng: number, maxLat: number) {
  return {
    type: 'Polygon' as const,
    coordinates: [
      [
        [minLng, minLat],
        [maxLng, minLat],
        [maxLng, maxLat],
        [minLng, maxLat],
        [minLng, minLat],
      ],
    ],
  };
}

describe('buildingHighlight geometry', () => {
  it('detects point inside canopy and attaches nearby low-rise station shop', () => {
    const station = {
      name: 'Neste Helsinki Paciuksenkatu',
      brand: 'Neste' as const,
      lng: 24.892,
      lat: 60.193,
    };

    const canopy = {
      geometry: rectPoly(24.89185, 60.19292, 24.89215, 60.19308),
      properties: { render_height: 5 },
    };
    const stationShop = {
      geometry: rectPoly(24.8921, 60.19318, 24.89245, 60.19334),
      properties: { render_height: 6 },
    };
    const tallApartmentAcrossStreet = {
      geometry: rectPoly(24.8921, 60.1932, 24.8926, 60.1934),
      properties: { render_height: 22 },
    };

    expect(pointInRing(station.lng, station.lat, canopy.geometry.coordinates[0])).toBe(true);
    expect(distPointToRingMeters(station.lng, station.lat, stationShop.geometry.coordinates[0])).toBeLessThan(24);

    const result = buildSelectedStationHighlightGeoJson(
      [canopy, stationShop, tallApartmentAcrossStreet],
      station
    );
    expect(result.features.length).toBe(2);
    expect(result.features.every((f) => f.properties?.isFallback === false)).toBe(true);
  });

  it('highlights only the pump canopy for cold unmanned Neste Express stations', () => {
    const station = {
      name: 'Neste Express Ratakatu',
      brand: 'Neste Express' as const,
      lng: 24.94,
      lat: 60.163,
    };

    const canopy = {
      geometry: rectPoly(24.9399, 60.16295, 24.9401, 60.16305),
      properties: { render_height: 5 },
    };
    const nearbyShop = {
      geometry: rectPoly(24.94015, 60.16318, 24.94045, 60.16332),
      properties: { render_height: 7 },
    };

    const result = buildSelectedStationHighlightGeoJson([canopy, nearbyShop], station);
    expect(result.features.length).toBe(1);
  });

  it('explodes OpenFreeMap merged MultiPolygons and selects only the canopy and companion building', () => {
    const station = {
      name: 'Neste Helsinki',
      brand: 'Neste' as const,
      lng: 24.88566,
      lat: 60.19664,
    };

    const mergedTileFeature = {
      geometry: {
        type: 'MultiPolygon' as const,
        coordinates: [
          rectPoly(24.8855, 60.19656, 24.88582, 60.19672).coordinates, // canopy under pin
          rectPoly(24.88572, 60.1968, 24.8861, 60.19698).coordinates, // adjacent station building
          rectPoly(24.895, 60.205, 24.896, 60.206).coordinates, // distant building in same MultiPolygon
          rectPoly(24.875, 60.19, 24.878, 60.192).coordinates, // huge distant block in same MultiPolygon
        ],
      },
      properties: { render_height: 4, render_min_height: 0 },
    };

    const result = buildSelectedStationHighlightGeoJson([mergedTileFeature], station);
    expect(result.features.length).toBe(2);
    expect(result.features.every((f) => f.geometry.type === 'Polygon')).toBe(true);
    expect(result.features.every((f) => f.properties?.isFallback === false)).toBe(true);
  });

  it('falls back cleanly to a 14m target pad when no OSM canopy is mapped', () => {
    const station = {
      name: 'SEO Rural',
      brand: 'SEO' as const,
      lng: 25.5,
      lat: 64.2,
    };
    const result = buildSelectedStationHighlightGeoJson([], station);
    expect(result.features.length).toBe(1);
    expect(result.features[0].properties?.isFallback).toBe(true);
  });
});
