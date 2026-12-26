import type { AreaBoardRow, MyLeagueSnapshot } from '../engine/leagues';
import { supabase } from './supabaseClient';

function ownAvatar(url: string | null): string | undefined {
  if (!url || !supabase) return undefined;
  const folder = supabase.storage.from('avatars').getPublicUrl('').data.publicUrl;
  return url.startsWith(folder) || url.startsWith('data:image/') ? url : undefined;
}

export async function fetchMyLeague(): Promise<MyLeagueSnapshot | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_league');
  if (error || !data) return null;
  const ans = data as { ok?: boolean } & Partial<MyLeagueSnapshot>;
  if (!ans.ok || !Array.isArray(ans.members)) return null;
  return {
    weekKey: String(ans.weekKey ?? ''),
    leagueId: Number(ans.leagueId ?? 1),
    leagueSlug: ans.leagueSlug ?? 'bronze',
    bestLeagueId: Number(ans.bestLeagueId ?? ans.leagueId ?? 1),
    groupNo: Number(ans.groupNo ?? 1),
    minWeekXp: Number(ans.minWeekXp ?? 20),
    confirmedOnly: Boolean(ans.confirmedOnly),
    areaBoardOptIn: Boolean(ans.areaBoardOptIn),
    lastWeekOutcome: ans.lastWeekOutcome ?? null,
    members: ans.members.map((m) => ({
      ...m,
      avatarUrl: ownAvatar(m.avatarUrl) ?? null,
    })),
  };
}

export async function fetchAreaBoard(
  level: 'country' | 'town',
  townName?: string
): Promise<AreaBoardRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('area_board', {
    p_level: level,
    p_name: level === 'town' ? townName ?? null : null,
  });
  if (error || !data) return [];
  const ans = data as { ok?: boolean; rows?: AreaBoardRow[] };
  if (!ans.ok || !Array.isArray(ans.rows)) return [];
  return ans.rows.map((r) => ({
    ...r,
    avatarUrl: ownAvatar(r.avatarUrl) ?? null,
  }));
}

export async function setAreaBoardOptIn(optIn: boolean): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('set_area_board_opt_in', { p_opt_in: optIn });
  if (error) return false;
  return Boolean((data as { ok?: boolean } | null)?.ok);
}
