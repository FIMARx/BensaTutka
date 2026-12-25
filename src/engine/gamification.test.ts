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
  rollStatsToNow,
  type DriverStats,
} from './gamification';

const stats = (over: Partial<DriverStats>): DriverStats => ({ ...DEFAULT_DRIVER_STATS, ...over });

describe('BensaTutka 10-League Clash Ladder & Retention Engine', () => {
  it('supports 10 leagues with III/II/I sub-divisions and requires 65,000+ XP for Bensa Legend', () => {
    expect(RANK_TIERS).toHaveLength(10);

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
      scope: 'finland',
      userCity: 'Helsinki',
      userHandle: '',
      userStats: DEFAULT_DRIVER_STATS,
      liveDrivers: [],
      includeCurrentUser: false,
    });
    expect(emptyBoard).toHaveLength(0);

    const board = buildWeeklyLeaderboard({
      scope: 'finland',
      userCity: 'Helsinki',
      userHandle: 'Nuori_M3',
      userStats: stats({ weeklyUpdates: 50, xp: 68500 }),
      liveDrivers: [
        { id: 'real-1', handle: 'Kuski_TRE', city: 'Tampere', weeklyUpdates: 12, xp: 2400, streakDays: 4 },
      ],
    });
    expect(board).toHaveLength(2);
    expect(board[0].handle).toBe('Nuori_M3');
    expect(board[0].isCurrentUser).toBe(true);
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
  const before = stats({ xp: 90, reportsCount: 4, dailyDateKey: '2026-12-24', weeklyResetKey: '2026-12-21' });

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
  const holder = { reporterId: 'driver-1', handle: 'Kuski_TRE', xp: 2400, updates: 3 };

  it('is free until somebody reports', () => {
    expect(getStationMayor(undefined, 'driver-2', 0)).toMatchObject({
      isUnclaimed: true,
      mayorHandle: null,
      updatesNeededToClaim: 1,
    });
  });

  it('stays with its holder on a tie', () => {
    expect(getStationMayor(holder, 'driver-2', 3)).toMatchObject({
      isUserMayor: false,
      mayorHandle: 'Kuski_TRE',
      mayorTier: 'gold',
      updatesNeededToClaim: 1,
    });
    expect(getStationMayor(holder, 'driver-2', 1).updatesNeededToClaim).toBe(3);
  });

  it('knows the driver by id, not by name', () => {
    expect(getStationMayor(holder, 'driver-1', 3).isUserMayor).toBe(true);
    expect(getStationMayor(holder, null, 0).isUserMayor).toBe(false);
    expect(countUserHeldCrowns({ a: holder, b: { ...holder, reporterId: 'driver-2' } }, 'driver-1')).toBe(1);
    expect(countUserHeldCrowns({ a: holder }, null)).toBe(0);
  });
});
