import { describe, expect, it } from 'vitest';
import {
  BADGE_DEFINITIONS,
  DEFAULT_DRIVER_STATS,
  RANK_TIERS,
  buildWeeklyLeaderboard,
  countUserHeldCrowns,
  describeProgress,
  evaluateActiveQuests,
  getBadgeStarProgress,
  getDriverProgress,
  getStationMayor,
  leagueTier,
  rollStatsToNow,
  xpRequiredForLevel,
  type DriverStats,
} from './gamification';

const stats = (over: Partial<DriverStats>): DriverStats => ({ ...DEFAULT_DRIVER_STATS, ...over });

describe('BensaTutka 10-League Clash Ladder & Retention Engine', () => {
  it('supports 10 leagues with III/II/I sub-divisions and requires 65,000+ XP for Bensa Legend', () => {
    expect(RANK_TIERS).toHaveLength(10);

    expect(xpRequiredForLevel(1)).toBe(0);
    expect(xpRequiredForLevel(2)).toBe(50);
    expect(xpRequiredForLevel(10)).toBe(1682);
    expect(xpRequiredForLevel(20)).toBe(5559);
    expect(xpRequiredForLevel(50)).toBe(25310);

    const bronze = getDriverProgress(20);
    expect(bronze.tier.id).toBe('bronze');
    expect(bronze.division).toBe('III');

    expect(getDriverProgress(1450).tier.id).toBe('gold');

    const emerald = getDriverProgress(6200);
    expect(emerald.tier.id).toBe('emerald');
    expect(emerald.fullTierLabelEn).toContain('Emerald');

    const titan = getDriverProgress(48000);
    expect(titan.tier.id).toBe('titan');
    expect(titan.nextTier?.id).toBe('legend');

    const legend = getDriverProgress(68000);
    expect(legend.tier.id).toBe('legend');
    expect(legend.division).toBeNull();
    expect(legend.nextTier).toBeNull();
  });

  it('tracks 4-star progressive badges, active quests, and real-only leaderboard drivers', () => {
    const contribBadge = BADGE_DEFINITIONS.find((b) => b.id === 'contributor')!;
    expect(getBadgeStarProgress(contribBadge, stats({ reportsCount: 10 }), 0).stars).toBe(1);
    expect(getBadgeStarProgress(contribBadge, stats({ reportsCount: 260 }), 0).stars).toBe(3);
    expect(getBadgeStarProgress(contribBadge, stats({ reportsCount: 1100 }), 0).stars).toBe(4);

    const quests = evaluateActiveQuests(stats({ weeklyUpdates: 10 }));
    expect(quests.find((q) => q.id.startsWith('weekly-grind'))?.completed).toBe(true);

    // Signed-out leaderboard with no real drivers in DB is genuinely empty (zero fake profiles)
    const emptyBoard = buildWeeklyLeaderboard({
      userHandle: '',
      userStats: DEFAULT_DRIVER_STATS,
      liveDrivers: [],
      includeCurrentUser: false,
    });
    expect(emptyBoard).toHaveLength(0);

    const board = buildWeeklyLeaderboard({
      userHandle: 'Nuori_M3',
      userStats: stats({ weeklyUpdates: 50, xp: 68500 }),
      liveDrivers: [
        { handle: 'Kuski_TRE', weeklyUpdates: 12, league: 3 },
        // The server's row about the driver is hours old; the driver's own numbers are newer
        { handle: 'nuori_m3', weeklyUpdates: 47, league: 9 },
      ],
    });
    expect(board).toHaveLength(2);
    expect(board[0].handle).toBe('Nuori_M3');
    expect(board[0]).toMatchObject({ isCurrentUser: true, weeklyUpdates: 50, league: 10 });
  });
});

describe('Finnish days', () => {
  it('names quests after the day and week in Finland, not in UTC', () => {
    // 00:30 on Monday 28 December in Helsinki; still Sunday in UTC
    const ids = evaluateActiveQuests(DEFAULT_DRIVER_STATS, new Date('2026-12-27T22:30:00Z')).map(
      (q) => q.id
    );
    expect(ids).toContain('daily-stale-2026-12-28');
    expect(ids).toContain('weekly-grind-2026-12-28');
  });
});

describe('rollStatsToNow', () => {
  // Thursday 24 December 2026, noon in UTC
  const now = new Date('2026-12-24T12:00:00Z');
  const active = stats({
    lastReportDateIso: '2026-12-24',
    streakDays: 4,
    dailyDateKey: '2026-12-24',
    dailyStaleRescues: 1,
    dailyPhotoScans: 2,
    weeklyResetKey: '2026-12-21',
    weeklyUpdates: 11,
    weeklyChainsReported: ['Neste', 'St1', 'ABC'],
  });

  it('keeps the numbers of today and this week', () => {
    expect(rollStatsToNow(active, now)).toEqual(active);
  });

  it("starts the day's quests again the next day", () => {
    const next = rollStatsToNow(active, new Date('2026-12-25T12:00:00Z'));
    expect(next).toMatchObject({ dailyStaleRescues: 0, dailyPhotoScans: 0, weeklyUpdates: 11 });
  });

  it("starts the week's quests again on Monday, whatever the server still has stored", () => {
    const next = rollStatsToNow(active, new Date('2026-12-28T12:00:00Z'));
    expect(next).toMatchObject({ weeklyUpdates: 0, weeklyChainsReported: [] });
    expect(evaluateActiveQuests(next, new Date('2026-12-28T12:00:00Z')).some((q) => q.completed)).toBe(false);
  });

  it('keeps a streak through the next day and ends it after a missed one', () => {
    expect(rollStatsToNow(active, new Date('2026-12-25T21:00:00Z')).streakDays).toBe(4);
    // 00:30 on the 26th in Finland
    expect(rollStatsToNow(active, new Date('2026-12-25T22:30:00Z')).streakDays).toBe(0);
  });

  it('has no streak for a driver who has never reported', () => {
    expect(rollStatsToNow(stats({ streakDays: 3 }), now).streakDays).toBe(0);
  });
});

describe('describeProgress', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const before = stats({ xp: 40, reportsCount: 4, dailyDateKey: '2026-12-24', weeklyResetKey: '2026-12-21' });

  it('tells what one action changed: level, division, quests and badges', () => {
    const after = { ...before, xp: 143, reportsCount: 5, dailyStaleRescues: 1 };
    const news = describeProgress({ stats: before, crowns: 0 }, { stats: after, crowns: 0 }, 'en', now);
    expect(news).toMatchObject({
      leveledUp: true,
      newLevel: 2,
      promotedTier: 'bronze',
      promotedLabel: 'Bronze II',
      completedQuests: ['Stale Rescue'],
      unlockedBadges: ['contributor'],
    });
  });

  it('stays quiet about what the driver already had', () => {
    const done = { ...before, xp: 143, reportsCount: 5, dailyStaleRescues: 1 };
    const news = describeProgress({ stats: done, crowns: 1 }, { stats: { ...done, xp: 148 }, crowns: 1 }, 'fi', now);
    expect(news.leveledUp).toBe(false);
    expect(news.promotedLabel).toBeUndefined();
    expect(news.completedQuests).toEqual([]);
    expect(news.unlockedBadges).toEqual([]);
  });

  it('counts a crown taken with this action', () => {
    const news = describeProgress({ stats: before, crowns: 0 }, { stats: before, crowns: 1 }, 'en', now);
    expect(news.unlockedBadges).toEqual(['mayor']);
  });
});

describe('Station crowns', () => {
  const holder = { updates: 3, league: 3, isMine: false };

  it('is free until somebody reports', () => {
    expect(getStationMayor(undefined, 0)).toMatchObject({
      isUnclaimed: true,
      updatesNeededToClaim: 1,
    });
  });

  it('stays with its holder on a tie', () => {
    expect(getStationMayor(holder, 3)).toMatchObject({
      isUserMayor: false,
      mayorTier: { id: 'gold' },
      updatesNeededToClaim: 1,
    });
    expect(getStationMayor(holder, 1).updatesNeededToClaim).toBe(3);
  });

  it('knows which crowns are the driver’s own', () => {
    const own = { ...holder, isMine: true };
    expect(getStationMayor(own, 3)).toMatchObject({ isUserMayor: true, updatesNeededToClaim: 0 });
    expect(countUserHeldCrowns({ a: own, b: holder })).toBe(1);
    expect(countUserHeldCrowns({})).toBe(0);
  });
});

describe('leagueTier', () => {
  it('counts the leagues from 1, like the server', () => {
    expect(leagueTier(1).id).toBe('bronze');
    expect(leagueTier(10).id).toBe('legend');
  });

  it('stays inside the list whatever the server sends', () => {
    expect(leagueTier(0).id).toBe('bronze');
    expect(leagueTier(11).id).toBe('legend');
  });

  it('has the same limits as the server’s functions', () => {
    // docs: width_bucket(xp, array[...]) in station_crowns and weekly_board
    expect(RANK_TIERS.map((tier) => tier.minXp)).toEqual([
      0, 400, 1200, 2800, 5500, 9500, 16000, 26000, 42000, 65000,
    ]);
  });
});
