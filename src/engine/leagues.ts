import type { RankTierId } from '../types/fuel';
import type { Language } from '../i18n/translations';

export type LeagueZone = 'promote' | 'safe' | 'demote';
export type LeagueOutcome = 'promoted' | 'stayed' | 'demoted' | null;

export interface WeeklyLeagueRule {
  id: number;
  slug: RankTierId;
  minWeekXp: number;
  confirmedOnly: boolean;
}

/** Matches `public.leagues` on the server (1..10). */
export const WEEKLY_LEAGUE_RULES: WeeklyLeagueRule[] = [
  { id: 1, slug: 'bronze', minWeekXp: 20, confirmedOnly: false },
  { id: 2, slug: 'silver', minWeekXp: 35, confirmedOnly: false },
  { id: 3, slug: 'gold', minWeekXp: 50, confirmedOnly: false },
  { id: 4, slug: 'platinum', minWeekXp: 75, confirmedOnly: false },
  { id: 5, slug: 'emerald', minWeekXp: 100, confirmedOnly: false },
  { id: 6, slug: 'crystal', minWeekXp: 140, confirmedOnly: false },
  { id: 7, slug: 'master', minWeekXp: 110, confirmedOnly: true },
  { id: 8, slug: 'champion', minWeekXp: 140, confirmedOnly: true },
  { id: 9, slug: 'titan', minWeekXp: 170, confirmedOnly: true },
  { id: 10, slug: 'legend', minWeekXp: 170, confirmedOnly: true },
];

export interface LeagueGroupMember {
  handle: string;
  avatarUrl: string | null;
  weekXp: number;
  confirmedXp: number;
  score: number;
  isMe: boolean;
  rank: number;
  zone: LeagueZone;
}

export interface MyLeagueSnapshot {
  weekKey: string;
  leagueId: number;
  leagueSlug: RankTierId;
  bestLeagueId: number;
  groupNo: number;
  minWeekXp: number;
  confirmedOnly: boolean;
  areaBoardOptIn: boolean;
  lastWeekOutcome: LeagueOutcome;
  members: LeagueGroupMember[];
}

export interface AreaBoardRow {
  handle: string;
  avatarUrl: string | null;
  leagueId: number;
  score: number;
  isMe: boolean;
}

export function leagueRuleById(id: number): WeeklyLeagueRule {
  const idx = Math.max(1, Math.min(10, Math.round(id))) - 1;
  return WEEKLY_LEAGUE_RULES[idx];
}

/** Mirrors the server's promotion/demotion rule for testing and client preview. */
export function computeLeagueZone(params: {
  leagueId: number;
  rank: number;
  totalMembers: number;
  score: number;
  minWeekXp: number;
}): LeagueZone {
  const { leagueId, rank, totalMembers, score, minWeekXp } = params;
  if (totalMembers <= 0) return 'safe';
  const promoteCut = Math.max(1, Math.ceil(totalMembers * 0.3));
  const demoteCount = Math.max(1, Math.floor(totalMembers * 0.3));
  if (leagueId < 10 && score >= minWeekXp && rank <= promoteCut) return 'promote';
  if (leagueId > 1 && score < minWeekXp && (totalMembers <= 2 || rank > totalMembers - demoteCount)) {
    return 'demote';
  }
  return 'safe';
}

/** Human-readable time left until Sunday 23:59 Finnish time. */
export function formatLeagueCountdown(now: Date, lang: Language): string {
  const fiNow = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Helsinki' }));
  const day = fiNow.getDay(); // 0 = Sun, 1 = Mon .. 6 = Sat
  const daysUntilMon = day === 0 ? 1 : 8 - day;
  const end = new Date(fiNow);
  end.setDate(fiNow.getDate() + daysUntilMon);
  end.setHours(0, 0, 0, 0);
  const diffMs = Math.max(0, end.getTime() - fiNow.getTime());
  const totalHours = Math.floor(diffMs / 3_600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (lang === 'fi') {
    if (days > 0) return `${days} pv ${hours} t jäljellä`;
    return `${Math.max(1, hours)} t jäljellä`;
  }
  if (days > 0) return `${days}d ${hours}h left`;
  return `${Math.max(1, hours)}h left`;
}
