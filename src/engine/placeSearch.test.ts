import { describe, expect, it } from 'vitest';
import type { CityHub } from '../types/fuel';
import { joinPlaces, placeFor, quickPlaces } from './placeSearch';

const place = (name: string, lat: number, lng: number, region = ''): CityHub => ({
  id: `test-${name}-${lat}`,
  name,
  region,
  lat,
  lng,
});
const names = (places: CityHub[]) => places.map((p) => p.name);

describe('quickPlaces', () => {
  it('puts names that begin with the text before other matches', () => {
    const found = names(quickPlaces('lapp'));
    expect(found[0]).toBe('Lappeenranta');
    expect(found).toContain('Rovaniemi'); // in the region Lappi
  });

  it('does not need the Finnish letters', () => {
    expect(names(quickPlaces('jyvaskyla'))).toEqual(['Jyväskylä']);
    expect(names(quickPlaces('Jyväskylä'))).toEqual(['Jyväskylä']);
  });

  it('suggests the big towns before anything is typed', () => {
    expect(names(quickPlaces('  ')).slice(0, 2)).toEqual(['Helsinki', 'Espoo']);
  });
});

describe('joinPlaces', () => {
  it('puts what was searched for before a known place that only mentions it', () => {
    const kuusamo = place('Kuusamo', 65.964, 29.189);
    expect(names(joinPlaces('kuusamo', [kuusamo]))).toEqual(['Kuusamo', 'Ruka (Kuusamo)']);
  });

  it('lists the same place once', () => {
    expect(joinPlaces('kotka', [place('Kotka', 60.467, 26.946)])).toHaveLength(1);
  });

  it('keeps the same street in different towns and different addresses near each other', () => {
    const found = joinPlaces('hämeenkatu 1', [
      place('Hämeenkatu 1', 61.498, 23.761, 'Tampere'),
      place('Hämeenkatu 1', 60.631, 24.859, 'Hyvinkää'),
      place('Hämeenkatu 10', 61.498, 23.764, 'Tampere'),
    ]);
    expect(found.map((p) => p.region)).toEqual(['Tampere', 'Hyvinkää', 'Tampere']);
  });
});

describe('placeFor', () => {
  const vaasa = place('Vaasa', 63.0951, 21.6165);
  const ruka = place('Ruka (Kuusamo)', 66.1656, 29.1462);

  it('takes the best match for what was typed', () => {
    expect(placeFor('vaa', [vaasa], false)).toBe(vaasa);
    expect(placeFor('Kuusamo', [ruka], true)).toBe(ruka);
  });

  it('waits for the search when nothing known begins with the text', () => {
    expect(placeFor('Mannerheimintie 10', [], false)).toBe('wait');
    expect(placeFor('Kuusamo', [ruka], false)).toBe('wait');
  });

  it('says so when there is no such place, and has nothing to say about an empty field', () => {
    expect(placeFor('Qwertykatu', [], true)).toBe('unknown');
    expect(placeFor('  ', [vaasa], true)).toBeNull();
  });
});
