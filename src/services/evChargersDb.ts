import type { Station, StationBrand, StationPerk } from '../types/fuel';
import { supabase } from './supabaseClient';

export interface EvChargerSnapshotRow {
  id: string;
  name: string;
  operator: string;
  brand: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  maxKw: number;
  connectors: number;
  dcPrice: number | null;
  acPrice: number | null;
  is247: boolean;
  updatedAt: string;
}

interface EvChargersPayload {
  generatedAt?: string;
  attribution?: string;
  rows?: EvChargerSnapshotRow[];
}

const VALID_BRANDS = new Set<StationBrand>(['Neste', 'Neste Express', 'St1', 'ABC', 'SEO', 'Other']);

function toStationBrand(raw: string): StationBrand {
  return VALID_BRANDS.has(raw as StationBrand) ? (raw as StationBrand) : 'Other';
}

export function evChargerRowToStation(row: EvChargerSnapshotRow): Station {
  const perks: StationPerk[] = ['ev_fast'];
  if (row.is247) perks.push('24_7');
  const updatedAt = row.updatedAt || new Date().toISOString();
  const hasPrice = typeof row.dcPrice === 'number' && Number.isFinite(row.dcPrice) && row.dcPrice >= 0.05;

  return {
    id: row.id,
    name: row.name,
    brand: toStationBrand(row.brand),
    city: row.city,
    region: '',
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    perks,
    prices: hasPrice
      ? {
          EV: {
            price: Number(row.dcPrice!.toFixed(3)),
            previousPrice: Number(row.dcPrice!.toFixed(3)),
            updatedAt,
            checkedAt: updatedAt,
            status: 'ok',
            reportId: null,
            confirmations: 3,
            flags: 0,
            photoVerified: false,
            gpsVerified: true,
            source: 'station_feed',
          },
        }
      : {},
    evMaxKw: row.maxKw,
    evConnectors: row.connectors,
    evOperator: row.operator,
    evAcPriceEur:
      typeof row.acPrice === 'number' && Number.isFinite(row.acPrice) && row.acPrice >= 0.05
        ? Number(row.acPrice.toFixed(3))
        : undefined,
    isEvFeed: true,
  };
}

let cachedStations: Station[] | null = null;
let inflight: Promise<Station[]> | null = null;

/**
 * Loads official Finnish DC fast charging hubs & live €/kWh tariffs (Fintraffic Digitraffic CC BY 4.0).
 * Only called when the user switches to EV mode — zero startup cost for petrol/diesel users.
 */
export async function fetchEvChargerStations(): Promise<Station[]> {
  if (cachedStations) return cachedStations;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const res = await fetch('/api/ev-chargers.json', {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const ct = res.headers.get('content-type') ?? '';
        if (ct.includes('application/json')) {
          const payload = (await res.json()) as EvChargersPayload;
          if (Array.isArray(payload.rows) && payload.rows.length > 0) {
            cachedStations = payload.rows.map(evChargerRowToStation);
            return cachedStations;
          }
        }
      }
    } catch {
      // Fall back to direct Supabase RPC (e.g. during local vite dev without Worker)
    }

    try {
      if (supabase) {
        const { data } = await supabase.rpc('public_ev_chargers_snapshot');
        const payload = data as EvChargersPayload | null;
        if (payload && Array.isArray(payload.rows) && payload.rows.length > 0) {
          cachedStations = payload.rows.map(evChargerRowToStation);
          return cachedStations;
        }
      }
    } catch {
      // Ignore network errors
    }

    return [];
  })().finally(() => {
    inflight = null;
  });

  return inflight;
}
