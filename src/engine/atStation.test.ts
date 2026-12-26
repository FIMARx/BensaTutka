import { describe, expect, it } from 'vitest';
import { atStation } from './atStation';
import { haversineKm } from './fuelMath';

// Base coordinate in Helsinki; ~0.0008993 deg latitude = 100 m north
const BASE = { lat: 60.1699, lng: 24.9384 };
const offsetNorth = (meters: number) => ({
  lat: BASE.lat + meters / 111_195,
  lng: BASE.lng,
});

const STATION_A = { id: 'st-a', ...BASE };
const STATION_B = { id: 'st-b', ...offsetNorth(120) };
const NOW = 1_800_000_000_000;

describe('atStation', () => {
  it('returns the station when within 150 m and standing, and null at 151 m', () => {
    const pos100 = offsetNorth(100);
    const pos151 = offsetNorth(151);
    expect(haversineKm(pos100.lat, pos100.lng, BASE.lat, BASE.lng) * 1000).toBeLessThan(105);
    expect(haversineKm(pos151.lat, pos151.lng, BASE.lat, BASE.lng) * 1000).toBeGreaterThan(150);

    expect(
      atStation({
        position: { ...pos100, at: NOW - 5_000, accuracyM: 12 },
        speedKmh: 0,
        stations: [STATION_A],
        lastStop: null,
        now: NOW,
      })
    ).toEqual({ stationId: 'st-a', stoppedAt: NOW - 5_000 });

    expect(
      atStation({
        position: { ...pos151, at: NOW - 5_000, accuracyM: 12 },
        speedKmh: 0,
        stations: [STATION_A],
        lastStop: null,
        now: NOW,
      })
    ).toBeNull();
  });

  it('allows speed under 15 km/h or null, and rejects 15 km/h or faster', () => {
    const pos = { ...offsetNorth(50), at: NOW - 1_000, accuracyM: 10 };

    expect(
      atStation({
        position: pos,
        speedKmh: 14,
        stations: [STATION_A],
        lastStop: null,
        now: NOW,
      })
    ).toEqual({ stationId: 'st-a', stoppedAt: NOW - 1_000 });

    expect(
      atStation({
        position: pos,
        speedKmh: 15,
        stations: [STATION_A],
        lastStop: null,
        now: NOW,
      })
    ).toBeNull();

    expect(
      atStation({
        position: pos,
        speedKmh: null,
        stations: [STATION_A],
        lastStop: null,
        now: NOW,
      })
    ).toEqual({ stationId: 'st-a', stoppedAt: NOW - 1_000 });
  });

  it('picks the nearer station when two stations are within 150 m', () => {
    // 90 m north of A → 90 m from A, 30 m from B
    const pos = { ...offsetNorth(90), at: NOW - 2_000, accuracyM: 10 };

    expect(
      atStation({
        position: pos,
        speedKmh: 0,
        stations: [STATION_A, STATION_B],
        lastStop: null,
        now: NOW,
      })
    ).toEqual({ stationId: 'st-b', stoppedAt: NOW - 2_000 });
  });

  it('remembers lastStop for up to 30 minutes after driving away, then drops it', () => {
    const farAway = { ...offsetNorth(2_500), at: NOW - 5_000, accuracyM: 15 };

    expect(
      atStation({
        position: farAway,
        speedKmh: 60,
        stations: [STATION_A],
        lastStop: { stationId: 'st-a', at: NOW - 29 * 60_000 },
        now: NOW,
      })
    ).toEqual({ stationId: 'st-a', stoppedAt: NOW - 29 * 60_000 });

    expect(
      atStation({
        position: farAway,
        speedKmh: 60,
        stations: [STATION_A],
        lastStop: { stationId: 'st-a', at: NOW - 31 * 60_000 },
        now: NOW,
      })
    ).toBeNull();
  });

  it('prefers the station you are standing at now over an earlier lastStop', () => {
    const atB = { ...STATION_B, at: NOW - 3_000, accuracyM: 10 };
    const farB = { id: 'st-b-far', ...offsetNorth(1_000) };
    const atFarB = { ...farB, at: NOW - 3_000, accuracyM: 10 };

    expect(
      atStation({
        position: atFarB,
        speedKmh: 0,
        stations: [STATION_A, farB],
        lastStop: { stationId: 'st-a', at: NOW - 5 * 60_000 },
        now: NOW,
      })
    ).toEqual({ stationId: 'st-b-far', stoppedAt: NOW - 3_000 });

    expect(
      atStation({
        position: atB,
        speedKmh: 0,
        stations: [STATION_A, STATION_B],
        lastStop: { stationId: 'st-a', at: NOW - 5 * 60_000 },
        now: NOW,
      })
    ).toEqual({ stationId: 'st-b', stoppedAt: NOW - 3_000 });
  });

  it('ignores a position older than 2 minutes and falls back to lastStop only', () => {
    const staleAtB = { ...offsetNorth(1_000), at: NOW - (2 * 60_000 + 1), accuracyM: 10 };
    const farB = { id: 'st-b', ...offsetNorth(1_000) };

    expect(
      atStation({
        position: staleAtB,
        speedKmh: 0,
        stations: [STATION_A, farB],
        lastStop: null,
        now: NOW,
      })
    ).toBeNull();

    expect(
      atStation({
        position: staleAtB,
        speedKmh: 0,
        stations: [STATION_A, farB],
        lastStop: { stationId: 'st-a', at: NOW - 10 * 60_000 },
        now: NOW,
      })
    ).toEqual({ stationId: 'st-a', stoppedAt: NOW - 10 * 60_000 });
  });

  it('ignores a position whose accuracyM is over 150 m', () => {
    expect(
      atStation({
        position: { ...BASE, at: NOW - 1_000, accuracyM: 151 },
        speedKmh: 0,
        stations: [STATION_A],
        lastStop: null,
        now: NOW,
      })
    ).toBeNull();

    expect(
      atStation({
        position: { ...BASE, at: NOW - 1_000, accuracyM: 150 },
        speedKmh: 0,
        stations: [STATION_A],
        lastStop: null,
        now: NOW,
      })
    ).toEqual({ stationId: 'st-a', stoppedAt: NOW - 1_000 });
  });

  it('ignores stations marked isOsmLive because the server does not know them', () => {
    const osmStation = { id: 'osm-1', ...BASE, isOsmLive: true };
    const knownStation = { id: 'st-known', ...offsetNorth(90) };

    expect(
      atStation({
        position: { ...BASE, at: NOW - 1_000, accuracyM: 10 },
        speedKmh: 0,
        stations: [osmStation],
        lastStop: null,
        now: NOW,
      })
    ).toBeNull();

    expect(
      atStation({
        position: { ...BASE, at: NOW - 1_000, accuracyM: 10 },
        speedKmh: 0,
        stations: [osmStation, knownStation],
        lastStop: null,
        now: NOW,
      })
    ).toEqual({ stationId: 'st-known', stoppedAt: NOW - 1_000 });
  });
});
