import type {
  DriverPageDraft,
  DriverReportReason,
  PublicDriverProfile,
} from '../engine/driverProfile';
import { supabase } from './supabaseClient';

export type ProfileServerAnswer<T = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

function db() {
  if (!supabase) throw new Error('No backend configured');
  return supabase;
}

function ownAvatar(url: string | null): string | undefined {
  if (!url || !supabase) return undefined;
  const folder = supabase.storage.from('avatars').getPublicUrl('').data.publicUrl;
  return url.startsWith(folder) || url.startsWith('data:image/') ? url : undefined;
}

export async function fetchDriverProfile(
  handle: string
): Promise<ProfileServerAnswer<{ profile: PublicDriverProfile }>> {
  if (!supabase) return { ok: false, error: 'no_answer' };
  const { data, error, status } = await supabase.rpc('driver_page', { p_handle: handle });
  if (error) {
    if (status === 0) return { ok: false, error: 'no_answer' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; error?: string; profile?: PublicDriverProfile } | null;
  if (!ans?.ok || !ans.profile) {
    return { ok: false, error: ans?.error ?? 'not_found' };
  }
  return {
    ok: true,
    profile: {
      ...ans.profile,
      avatarUrl: ownAvatar(ans.profile.avatarUrl) ?? null,
    },
  };
}

export async function saveDriverProfile(
  draft: DriverPageDraft
): Promise<ProfileServerAnswer<object>> {
  const { data, error, status } = await db().rpc('save_driver_page', { p_page: draft });
  if (error) {
    if (status === 0) return { ok: false, error: 'no_answer' };
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true };
}

export async function reportDriverProfile(
  handle: string,
  reason: DriverReportReason,
  details = ''
): Promise<ProfileServerAnswer<object>> {
  const { data, error, status } = await db().rpc('report_driver', {
    p_handle: handle,
    p_reason: reason,
    p_details: details,
  });
  if (error) {
    if (status === 0) return { ok: false, error: 'no_answer' };
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true };
}

export async function blockDriverProfile(
  handle: string,
  block: boolean
): Promise<ProfileServerAnswer<{ blocked: boolean }>> {
  const { data, error, status } = await db().rpc('block_driver', {
    p_handle: handle,
    p_block: block,
  });
  if (error) {
    if (status === 0) return { ok: false, error: 'no_answer' };
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; blocked?: boolean; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true, blocked: Boolean(ans.blocked) };
}

export async function fetchBlockedHandles(): Promise<string[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('my_blocked_handles');
  if (error || !Array.isArray(data)) return [];
  return data.map((h) => String(h));
}

export async function exportMyDriverData(): Promise<
  ProfileServerAnswer<{ payload: Record<string, unknown> }>
> {
  const { data, error, status } = await db().rpc('export_my_data');
  if (error) {
    if (status === 0) return { ok: false, error: 'no_answer' };
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as ({ ok?: boolean; error?: string } & Record<string, unknown>) | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true, payload: ans };
}

export async function deleteMyAccount(): Promise<ProfileServerAnswer<object>> {
  const client = db();
  const { data: sess } = await client.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) return { ok: false, error: 'auth_required' };
  const { data, error } = await client.functions.invoke('delete-account', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (error) return { ok: false, error: 'server_error' };
  const ans = data as { ok?: boolean; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  await client.auth.signOut().catch(() => {});
  return { ok: true };
}
