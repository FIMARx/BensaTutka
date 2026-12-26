import { describe, expect, it } from 'vitest';
import { RANK_TIERS } from './gamification';
import { WEEKLY_LEAGUE_RULES, computeLeagueZone, formatLeagueCountdown } from './leagues';

describe('weekly leagues engine', () => {
  it('stays synced with all 10 RANK_TIERS slugs and Master+ confirmed-only rule', () => {
    expect(WEEKLY_LEAGUE_RULES).toHaveLength(10);
    expect(WEEKLY_LEAGUE_RULES.map((r) => r.slug)).toEqual(RANK_TIERS.map((t) => t.id));
    expect(WEEKLY_LEAGUE_RULES.slice(0, 6).every((r) => !r.confirmedOnly)).toBe(true);
    expect(WEEKLY_LEAGUE_RULES.slice(6).every((r) => r.confirmedOnly)).toBe(true);
  });

  it('promotes top 30% who hit minimum and demotes bottom 30% who missed it', () => {
    // 10 members in Gold (min 50): top 3 promote if >= 50, bottom 3 demote if < 50
    expect(
      computeLeagueZone({ leagueId: 3, rank: 2, totalMembers: 10, score: 65, minWeekXp: 50 })
    ).toBe('promote');
    expect(
      computeLeagueZone({ leagueId: 3, rank: 1, totalMembers: 10, score: 30, minWeekXp: 50 })
    ).toBe('safe');
    expect(
      computeLeagueZone({ leagueId: 3, rank: 9, totalMembers: 10, score: 15, minWeekXp: 50 })
    ).toBe('demote');
    // Hitting minimum always protects from demotion even at rank 10
    expect(
      computeLeagueZone({ leagueId: 3, rank: 10, totalMembers: 10, score: 50, minWeekXp: 50 })
    ).toBe('safe');
    // Bronze never demotes; Legend never promotes
    expect(
      computeLeagueZone({ leagueId: 1, rank: 10, totalMembers: 10, score: 0, minWeekXp: 20 })
    ).toBe('safe');
    expect(
      computeLeagueZone({ leagueId: 10, rank: 1, totalMembers: 10, score: 500, minWeekXp: 170 })
    ).toBe('safe');
  });

  it('formats Finnish and English countdown strings', () => {
    const wed = new Date('2026-12-23T12:00:00Z');
    expect(formatLeagueCountdown(wed, 'fi')).toMatch(/\d+ pv \d+ t jäljellä/);
    expect(formatLeagueCountdown(wed, 'en')).toMatch(/\d+d \d+h left/);
  });
});
