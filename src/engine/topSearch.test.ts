import { describe, expect, it } from 'vitest';
import { topSearch } from './topSearch';
import { loadStations } from '../data/stationStore';

const STATIONS = await loadStations();

const found = (query: string) => topSearch(query, STATIONS);

describe('topSearch', () => {
  it('puts stations of the town itself first, at most 4 stations and 4 places', () => {
    const { stations, places } = found('jyväs');
    expect(stations.map((s) => s.city)).toEqual(['Jyväskylä', 'Jyväskylä', 'Jyväskylä', 'Jyväskylä']);
    expect(places[0].name).toBe('Jyväskylä');
    expect(places.length).toBeLessThanOrEqual(4);
  });

  it('works without dots and with several words', () => {
    expect(found('jyvas')).toEqual(found('jyväs'));
    expect(found('neste keljo').stations.map((s) => s.id)).toEqual(['fi-w-216987992']);
  });

  it('finds nothing for fewer than 2 letters', () => {
    expect(found('j')).toEqual({ stations: [], places: [] });
    expect(found(' j ')).toEqual({ stations: [], places: [] });
  });
});
