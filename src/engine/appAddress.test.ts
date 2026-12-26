import { describe, expect, it } from 'vitest';
import { readAddress, stationLink, writeAddress } from './appAddress';
import { loadStations } from '../data/stationStore';

const STATIONS = await loadStations();

const read = (path: string) => readAddress(new URL(path, 'https://bensatutka.fi'));
const map = { tab: 'map', stationId: null };

describe('appAddress', () => {
  it('knows every page both ways', () => {
    for (const tab of ['map', 'route', 'radar', 'ranks', 'discounts', 'garage', 'settings', 'me', 'points', 'privacy', 'terms'] as const) {
      expect(read(writeAddress({ tab, stationId: null })).place).toEqual({ tab, stationId: null });
    }
    expect(writeAddress({ tab: 'points', stationId: null })).toBe('/pisteet');
    expect(writeAddress({ tab: 'privacy', stationId: null })).toBe('/tietosuoja');
    expect(writeAddress({ tab: 'terms', stationId: null })).toBe('/ehdot');
    expect(read('/hinnat/jyvaskyla')).toEqual({
      place: { tab: 'town', stationId: null, townSlug: 'jyvaskyla' },
      fuel: null,
    });
    expect(writeAddress({ tab: 'town', stationId: null, townSlug: 'jyvaskyla' })).toBe('/hinnat/jyvaskyla');
  });

  it('opens stations from new and old links', () => {
    const place = { tab: 'map', stationId: 'fi-w-169619547' };
    expect(read('/asema/fi-w-169619547')).toEqual({ place, fuel: null });
    expect(read('/?station=fi-w-169619547&fuel=diesel')).toEqual({ place, fuel: 'diesel' });
    expect(stationLink('https://bensatutka.fi', 'fi-w-169619547', 'diesel')).toBe(
      'https://bensatutka.fi/asema/fi-w-169619547?fuel=diesel'
    );
  });

  it('opens driver profiles from /kuski/<handle> and rejects invalid handles', () => {
    expect(read('/kuski/FIMARx')).toEqual({
      place: { tab: 'driver', stationId: null, driverHandle: 'FIMARx' },
      fuel: null,
    });
    expect(writeAddress({ tab: 'driver', stationId: null, driverHandle: 'FIMARx' })).toBe(
      '/kuski/FIMARx'
    );
    expect(read('/kuski/')).toEqual({ place: map, fuel: null });
    expect(read('/kuski/a<b')).toEqual({ place: map, fuel: null });
  });

  it('shows the map for anything it does not know', () => {
    for (const path of ['/tuntematon', '/asema/', '/asema/%E4%BD', '/asema/a<b', '/asema/a/b', '/?fuel=vesi']) {
      expect(read(path)).toEqual({ place: map, fuel: null });
    }
  });

  it('has an address for every station in the list', () => {
    const lost = STATIONS.filter(
      ({ id }) => read(writeAddress({ tab: 'map', stationId: id })).place.stationId !== id
    );
    expect(lost).toEqual([]);
  });
});
