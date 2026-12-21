import { describe, expect, it } from 'vitest';
import { INITIAL_FINLAND_STATIONS } from '../data/finlandStations';
import {
  BADGE_DEFINITIONS,
  DEFAULT_DRIVER_STATS,
  RANK_TIERS,
  awardPriceReportXp,
  buildWeeklyLeaderboard,
  evaluateActiveQuests,
  getBadgeStarProgress,
  getDriverProgress,
  getStationMayor,
} from './gamification';

describe('BensaTutka 10-League Clash Ladder & Retention Engine', () => {
  it('supports 10 leagues with III/II/I sub-divisions and requires 65,000+ XP for Bensa Legend', () => {
    expect(RANK_TIERS).toHaveLength(10);

    const bronze = getDriverProgress(20);
    expect(bronze.tier.id).toBe('bronze');
    expect(bronze.division).toBe('III');
    expect(bronze.instantAutoPublish).toBe(false);

    const gold = getDriverProgress(1450);
    expect(gold.tier.id).toBe('gold');
    expect(gold.instantAutoPublish).toBe(true);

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

  it('awards 2x stale bounty, new Finnish town stamp, quest chests, and station mayorship', () => {
    const tampereStation = INITIAL_FINLAND_STATIONS.find((s) => s.city === 'Tampere')!;
    const staleIso = new Date(Date.now() - 18 * 3_600_000).toISOString();

    const res = awardPriceReportXp({
      station: tampereStation,
      gradesCount: 2,
      reportedPriceEur: 1.69,
      localMedianEur: 1.76,
      photoVerified: true,
      gpsVerified: true,
      previousUpdatedAtIso: staleIso,
      currentStats: {
        ...DEFAULT_DRIVER_STATS,
        xp: 350,
        reportsCount: 4,
        weeklyUpdates: 3,
        visitedCities: ['Helsinki'],
        visitedStationIds: [],
        stationUpdateCounts: { [tampereStation.id]: 10 },
        dailyStaleRescues: 0,
        dailyPhotoScans: 0,
        claimedQuestIds: [],
      },
      lang: 'en',
    });

    expect(res.isStaleBounty).toBe(true);
    expect(res.newTownUnlocked).toBe('Tampere');
    expect(res.completedQuests.length).toBeGreaterThanOrEqual(2); // Stale Rescue + Pylon Scout!
    expect(res.totalXp).toBeGreaterThanOrEqual(250);
    expect(res.nextStats.communitySavedEur).toBeGreaterThan(DEFAULT_DRIVER_STATS.communitySavedEur);
    expect(res.nextStats.visitedCities).toContain('Tampere');

    const unclaimed = getStationMayor(tampereStation, DEFAULT_DRIVER_STATS, 'Nuori_M3');
    expect(unclaimed.isUnclaimed).toBe(true);
    expect(unclaimed.mayorHandle).toBeNull();

    const mayor = getStationMayor(tampereStation, res.nextStats, 'Nuori_M3');
    expect(mayor.isUserMayor).toBe(true);
    expect(mayor.mayorHandle).toBe('Nuori_M3');
  });

  it('tracks 4-star progressive badges, active quests, and real-only leaderboard drivers', () => {
    const contribBadge = BADGE_DEFINITIONS.find((b) => b.id === 'contributor')!;
    expect(getBadgeStarProgress(contribBadge, { ...DEFAULT_DRIVER_STATS, reportsCount: 10 }, 0).stars).toBe(1);
    expect(getBadgeStarProgress(contribBadge, { ...DEFAULT_DRIVER_STATS, reportsCount: 260 }, 0).stars).toBe(3);
    expect(getBadgeStarProgress(contribBadge, { ...DEFAULT_DRIVER_STATS, reportsCount: 1100 }, 0).stars).toBe(4);

    const quests = evaluateActiveQuests({ ...DEFAULT_DRIVER_STATS, weeklyUpdates: 10 });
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
      userStats: { ...DEFAULT_DRIVER_STATS, weeklyUpdates: 50, xp: 68500 },
      liveDrivers: [
        { id: 'real-1', handle: 'Kuski_TRE', city: 'Tampere', weeklyUpdates: 12, xp: 2400, streakDays: 4 },
      ],
    });
    expect(board).toHaveLength(2);
    expect(board[0].handle).toBe('Nuori_M3');
    expect(board[0].isCurrentUser).toBe(true);
  });
});
