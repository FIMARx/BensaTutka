import type { FuelType, StationBrand } from '../types/fuel';
import { supabase } from './supabaseClient';

export interface StationPriceHistoryPoint {
  fuelType: FuelType;
  price: number;
  source: string;
  recordedAt: string;
}

export interface StationSuggestionInput {
  kind: 'new' | 'closed' | 'rename' | 'brand';
  stationId?: string;
  name: string;
  brand?: StationBrand;
  city: string;
  address: string;
  lat?: number;
  lng?: number;
  details: string;
}

export async function fetchStationPriceHistory(
  stationId: string,
  days = 14
): Promise<StationPriceHistoryPoint[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('station_price_history', {
    p_station_id: stationId,
    p_days: days,
  });
  if (error || !Array.isArray(data)) return [];
  return data.map((row: Record<string, unknown>) => ({
    fuelType: String(row.fuelType) as FuelType,
    price: Number(row.price),
    source: String(row.source ?? 'community'),
    recordedAt: String(row.recordedAt ?? ''),
  }));
}

export async function suggestStationChange(
  payload: StationSuggestionInput
): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: 'no_answer' };
  const { data, error, status } = await supabase.rpc('suggest_station_change', {
    p_payload: payload,
  });
  if (error) {
    if (status === 0) return { ok: false, error: 'no_answer' };
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; id?: number; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true, id: Number(ans.id ?? 0) };
}
