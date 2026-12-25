import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

/**
 * No request, reading the answer included, takes longer than 15 seconds. A plain abort on purpose:
 * the client tries reads that "timed out" three more times, so the app would wait for a minute.
 */
const fetchWithLimit: typeof fetch = (input, init) => {
  const limit = new AbortController();
  setTimeout(() => limit.abort(), 15_000);
  init?.signal?.addEventListener('abort', () => limit.abort());
  return fetch(input, { ...init, signal: limit.signal });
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
