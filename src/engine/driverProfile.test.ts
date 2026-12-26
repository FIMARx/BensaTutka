import { describe, expect, it } from 'vitest';
import {
  buildSocialUrl,
  computeDriverAccuracy,
  computePrestigeBadges,
  normalizeSocialHandle,
  profileLink,
  toPublicBadgeStats,
  validateDriverPageDraft,
  type PublicDriverProfile,
} from './driverProfile';

describe('driverProfile rules', () => {
  it('strips leading @ and builds safe social URLs without allowing arbitrary links', () => {
    expect(normalizeSocialHandle('  @@fimarx  ')).toBe('fimarx');
    expect(buildSocialUrl('instagram', '@fimarx')).toBe('https://www.instagram.com/fimarx/');
    expect(buildSocialUrl('tiktok', 'fimarx')).toBe('https://www.tiktok.com/@fimarx');
    expect(buildSocialUrl('discord', 'fimarx')).toBeNull();
    expect(buildSocialUrl('instagram', 'https://evil.test/x')).toBeNull();
    expect(buildSocialUrl('x', 'user/path')).toBeNull();
  });

  it('rejects links in bio, overly long bios, and more than 5 socials', () => {
    const withUrl = validateDriverPageDraft(
      { bio: 'Check https://spam.example now', homeTown: '', carLabel: '', socials: {}, socialsPublic: false },
      'en'
    );
    expect(withUrl.ok).toBe(false);

    const tooLong = validateDriverPageDraft(
      { bio: 'a'.repeat(161), homeTown: '', carLabel: '', socials: {}, socialsPublic: false },
      'fi'
    );
    expect(tooLong.ok).toBe(false);

    const tooMany = validateDriverPageDraft(
      {
        bio: 'Driver in Espoo',
        homeTown: 'Espoo',
        carLabel: 'Seat Toledo',
        socials: {
          instagram: 'a',
          tiktok: 'b',
          youtube: 'c',
          snapchat: 'd',
          x: 'e',
          twitch: 'f',
        },
        socialsPublic: true,
      },
      'en'
    );
    expect(tooMany.ok).toBe(false);

    const valid = validateDriverPageDraft(
      {
        bio: 'Tankkaan Espoossa ja päivitän hinnat!',
        homeTown: 'Espoo',
        carLabel: 'Seat Toledo',
        socials: { instagram: '@fimarx', discord: 'fimarx' },
        socialsPublic: true,
      },
      'fi'
    );
    expect(valid).toEqual({
      ok: true,
      clean: {
        bio: 'Tankkaan Espoossa ja päivitän hinnat!',
        homeTown: 'Espoo',
        carLabel: 'Seat Toledo',
        socials: { instagram: 'fimarx', discord: 'fimarx' },
        socialsPublic: true,
      },
    });
  });

  it('computes accuracy, profile links, and public badge stats cleanly', () => {
    expect(computeDriverAccuracy(0, 0)).toBeNull();
    expect(computeDriverAccuracy(9, 1)).toBe(90);
    expect(profileLink('https://bensatutka.fi', 'FIMARx')).toBe('https://bensatutka.fi/kuski/FIMARx');

    const profile: PublicDriverProfile = {
      handle: 'FIMARx',
      avatarUrl: null,
      xp: 294,
      reportsCount: 24,
      weeklyUpdates: 10,
      streakDays: 3,
      goodWeeks: 2,
      judgedRight: 8,
      judgedWrong: 1,
      photoReportsCount: 2,
      staleBountiesCount: 5,
      trollsFlaggedCount: 1,
      stationsCount: 4,
      citiesCount: 2,
      crownsCount: 3,
      memberSince: '2026-12-21T13:39:47Z',
      bio: '',
      homeTown: 'Espoo',
      carLabel: 'Seat Toledo',
      socials: {},
      socialsPublic: false,
      socialsUnlocked: true,
      confirmedChecksNeeded: 0,
      isSelf: false,
      isBlocked: false,
      isHidden: false,
    };
    const stats = toPublicBadgeStats(profile);
    expect(stats.visitedCities).toHaveLength(2);
    expect(stats.visitedStationIds).toHaveLength(4);
    expect(stats.reportsCount).toBe(24);

    const top1 = computePrestigeBadges({ ...profile, finlandRank: 1, weeklyRank: 1, crownsCount: 11 }, 'en');
    expect(top1.map((b) => b.id)).toEqual(['finland_1', 'weekly_1', 'crowns_legend', 'founder_2026']);
    expect(top1[0].tone).toBe('gold');

    const top100 = computePrestigeBadges({ ...profile, finlandRank: 74, weeklyRank: 8, crownsCount: 0 }, 'fi');
    expect(top100.map((b) => b.id)).toEqual(['finland_100', 'weekly_10', 'founder_2026']);
    expect(top100[0].label).toBe('Top 100 Suomessa');
  });
});
