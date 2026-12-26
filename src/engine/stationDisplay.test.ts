import { describe, expect, it } from 'vitest';
import type { Station } from '../types/fuel';
import { getCleanStationTitle, matchesStationQuery } from './stationDisplay';

const ST1_NUPURI: Station = {
  id: 'st1-nupuri',
  name: 'St1 Espoo Automat Nupuri',
  brand: 'St1',
  city: 'Espoo',
  region: 'Uusimaa',
  address: 'Nupurinkalliontie 1, 02820 Espoo',
  lat: 60.222,
  lng: 24.64,
  perks: ['24_7'],
  prices: {},
};

const TOOLON_NESTE: Station = {
  id: 'neste-toolo',
  name: 'Neste Express',
  brand: 'Neste',
  city: 'Helsinki',
  region: 'Uusimaa',
  address: 'Helsinki',
  lat: 60.1795,
  lng: 24.9206,
  perks: ['car_wash', 'touchless_wash', 'free_air'],
  supportsRe85: true,
  prices: {},
};

const ABC_ESPOO: Station = {
  id: 'abc-espoo',
  name: 'ABC Nihtisilta',
  brand: 'ABC',
  city: 'Espoo',
  region: 'Uusimaa',
  address: 'Nihtisillankuja 4, Espoo',
  lat: 60.2072,
  lng: 24.7568,
  perks: ['24_7', 'shop_cafe', 'vacuum'],
  prices: {},
};

describe('matchesStationQuery', () => {
  it('matches cleaned display titles like "St1 Nupuri" when raw OSM name includes the city', () => {
    expect(getCleanStationTitle(ST1_NUPURI)).toBe('St1 Nupuri');
    expect(matchesStationQuery(ST1_NUPURI, 'St1 Nupuri')).toBe(true);
    expect(matchesStationQuery(ST1_NUPURI, 'nupuri st1')).toBe(true);
    expect(matchesStationQuery(ST1_NUPURI, 'St 1 Nupuri')).toBe(true);
    expect(matchesStationQuery(ST1_NUPURI, 'St1 Espoo')).toBe(true);
    expect(matchesStationQuery(ST1_NUPURI, 'Nupurinkalliontie')).toBe(true);
    expect(matchesStationQuery(ST1_NUPURI, 'Neste Nupuri')).toBe(false);
  });

  it('matches Finnish districts and ignores accents', () => {
    expect(matchesStationQuery(TOOLON_NESTE, 'Töölö')).toBe(true);
    expect(matchesStationQuery(TOOLON_NESTE, 'toolo')).toBe(true);
    expect(matchesStationQuery(TOOLON_NESTE, 'neste toolo')).toBe(true);
  });

  it('matches everyday perk, loyalty, and fuel search terms in FI and EN', () => {
    expect(matchesStationQuery(TOOLON_NESTE, 'pesu helsinki')).toBe(true);
    expect(matchesStationQuery(TOOLON_NESTE, 'harjaton')).toBe(true);
    expect(matchesStationQuery(TOOLON_NESTE, 'car wash')).toBe(true);
    expect(matchesStationQuery(TOOLON_NESTE, 'plussa')).toBe(true);
    expect(matchesStationQuery(TOOLON_NESTE, 'ilma')).toBe(true);
    expect(matchesStationQuery(TOOLON_NESTE, 'e85')).toBe(true);
    expect(matchesStationQuery(ST1_NUPURI, 'e85')).toBe(false);

    expect(matchesStationQuery(ST1_NUPURI, '24/7 espoo')).toBe(true);
    expect(matchesStationQuery(ST1_NUPURI, 'shell nupuri')).toBe(true);
    expect(matchesStationQuery(ABC_ESPOO, 's-bonus espoo')).toBe(true);
    expect(matchesStationQuery(ABC_ESPOO, 'kahvi')).toBe(true);
    expect(matchesStationQuery(ABC_ESPOO, 'imuri')).toBe(true);
  });
});
