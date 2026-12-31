import type { EvChargeType, Station, StationBrand, StationPerk } from '../types/fuel';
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
  acMaxKw?: number;
  acConnectors?: number;
  dcPrice: number | null;
  acPrice: number | null;
  dcStartFee?: number | null;
  dcTimeFee?: number | null;
  dcTimeFreeMin?: number | null;
  acStartFee?: number | null;
  acTimeFee?: number | null;
  acTimeFreeMin?: number | null;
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
  const perks: StationPerk[] = [];
  if (row.maxKw >= 40) perks.push('ev_fast');
  if (row.is247) perks.push('24_7');
  const updatedAt = row.updatedAt || new Date().toISOString();
  const dcPrice =
    typeof row.dcPrice === 'number' && Number.isFinite(row.dcPrice) && row.dcPrice >= 0.05
      ? Number(row.dcPrice.toFixed(3))
      : undefined;
  const acPrice =
    typeof row.acPrice === 'number' && Number.isFinite(row.acPrice) && row.acPrice >= 0.05
      ? Number(row.acPrice.toFixed(3))
      : undefined;
  const positiveFee = (v: number | null | undefined, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? Number(v.toFixed(3)) : undefined;
  const positiveMin = (v: number | null | undefined) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined;
  const initialPrice = dcPrice ?? acPrice;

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
    prices:
      initialPrice !== undefined
        ? {
            EV: {
              price: initialPrice,
              previousPrice: initialPrice,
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
    evMaxKw: row.maxKw > 0 ? row.maxKw : undefined,
    evConnectors: row.connectors > 0 ? row.connectors : undefined,
    evAcMaxKw: row.acMaxKw && row.acMaxKw > 0 ? row.acMaxKw : undefined,
    evAcConnectors: row.acConnectors && row.acConnectors > 0 ? row.acConnectors : undefined,
    evOperator: row.operator,
    evDcPriceEur: dcPrice,
    evAcPriceEur: acPrice,
    evDcStartFeeEur: positiveFee(row.dcStartFee, 15),
    evDcTimeFeeEurMin: positiveFee(row.dcTimeFee, 3),
    evDcTimeFreeMin: positiveMin(row.dcTimeFreeMin),
    evAcStartFeeEur: positiveFee(row.acStartFee, 15),
    evAcTimeFeeEurMin: positiveFee(row.acTimeFee, 3),
    evAcTimeFreeMin: positiveMin(row.acTimeFreeMin),
    evSyncedAt: updatedAt,
    isEvFeed: true,
  };
}

/** Whether an AFIR EV charging hub offers the requested charging mode (DC fast vs AC). */
export function supportsEvChargeMode(station: Station, mode: EvChargeType): boolean {
  if (!station.isEvFeed) return true;
  if (mode === 'AC') {
    return Boolean(station.evAcPriceEur !== undefined || (station.evAcMaxKw ?? 0) > 0);
  }
  return (station.evMaxKw ?? 0) >= 20;
}

/** Projects live AFIR EV hubs onto DC or AC pricing, merging community EV reports on unpriced hubs. */
export function applyEvChargeMode(
  evChargers: Station[],
  livePrices: Record<string, Station['prices']>,
  mode: EvChargeType,
  livePerks?: Record<string, StationPerk[]>
): Station[] {
  const out: Station[] = [];
  for (const s of evChargers) {
    if (!supportsEvChargeMode(s, mode)) continue;
    const perks = livePerks?.[s.id] ?? s.perks;
    const feedPrice = mode === 'AC' ? s.evAcPriceEur : s.evDcPriceEur;
    if (feedPrice !== undefined) {
      const ts = s.evSyncedAt ?? s.prices.EV?.updatedAt ?? new Date().toISOString();
      out.push({
        ...s,
        perks,
        evActiveMode: mode,
        prices: {
          EV: {
            price: feedPrice,
            previousPrice: feedPrice,
            updatedAt: ts,
            checkedAt: ts,
            status: 'ok',
            reportId: null,
            confirmations: 3,
            flags: 0,
            photoVerified: false,
            gpsVerified: true,
            source: 'station_feed',
          },
        },
      });
    } else {
      // Avoid leaking a community DC price into AC mode on a hub that already has a live DC price
      const otherModeHasFeed = mode === 'AC' ? s.evDcPriceEur !== undefined : s.evAcPriceEur !== undefined;
      const reportedEv = otherModeHasFeed ? undefined : livePrices[s.id]?.EV;
      out.push(
        reportedEv
          ? { ...s, perks, evActiveMode: mode, prices: { EV: reportedEv } }
          : { ...s, perks, evActiveMode: mode, prices: {} }
      );
    }
  }
  return out;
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
