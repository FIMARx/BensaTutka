import { createLoadable } from '../engine/loadable';
import { isServerReachable } from '../services/reachable';
import type { Station, StationBrand, StationPerk } from '../types/fuel';

interface CompactRawStation {
  i: string;
  n: string;
  b: StationBrand;
  c: string;
  a: string;
  la: number;
  ln: number;
  p: StationPerk[];
  e85: number;
  hvo?: number;
  cng?: number;
  lpo?: number;
}

const expand = (s: CompactRawStation): Station => ({
  id: s.i,
  name: s.n,
  brand: s.b,
  city: s.c,
  region: s.la >= 65.5 ? 'Pohjois-Suomi' : s.la >= 62.5 ? 'Keski-Suomi' : 'Etelä-Suomi',
  address: s.a,
  lat: s.la,
  lng: s.ln,
  perks: [...s.p],
  prices: {},
  supportsRe85: s.e85 === 1,
  supportsHvo: s.hvo === 1,
  supportsCng: s.cng === 1,
  supportsLpo: s.lpo === 1,
});

/** All stations of the country, without prices. A file of its own, loaded beside the app. */
export async function loadStations(): Promise<Station[]> {
  const { default: raw } = await import('./finlandStationsAll.json');
  return (raw as CompactRawStation[]).map(expand);
}

export const stationList = createLoadable(loadStations, isServerReachable);
