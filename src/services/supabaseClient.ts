import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { limitSignal } from './limitSignal';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

/**
 * No request, reading the answer included, takes longer than 15 seconds. The client reads the
 * answer after this function has returned, so the limit is only lifted when the request fails.
 */
const fetchWithLimit: typeof fetch = async (input, init) => {
  const limit = limitSignal(15_000, init?.signal);
  try {
    return await fetch(input, { ...init, signal: limit.signal });
  } catch (error) {
    limit.done();
    throw error;
  }
};

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: { fetch: fetchWithLimit },
    })
  : null;
