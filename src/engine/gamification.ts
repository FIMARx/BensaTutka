import type {
  BadgeId,
  EvaluatedStation,
  RankDivision,
  RankTierId,
  StationBrand,
} from '../types/fuel';
import type { Language } from '../i18n/translations';
import { daysBetween, finnishDateKey, finnishWeekKey } from './finnishTime';
import type { StationMayor } from './stationMayors';

/**
 * The server pays XP for reports, votes and fill-ups, but not yet for finished quests and badge
 * stars, so their amounts are not shown. Set this to true after applying the database change in
 * supabase/migrations that pays them.
 */
export const SERVER_PAYS_BONUS_XP: boolean = false;

export interface RankTierDefinition {
  id: RankTierId;
  minXp: number;
  nameEn: string;
  nameFi: string;
  accentHex: string;
  hasDivisions: boolean;
}

/**
 * 10 Clash-of-Clans-inspired progressive leagues.
 * Each league from Bronze through Titan has III -> II -> I sub-divisions so
 * drivers always have a tangible near-term promotion, while Bensa Legend
 * requires 65,000+ XP (~1,500 real contributions) — a true Finnish Hall of Fame rank.
 */
export const RANK_TIERS: RankTierDefinition[] = [
  {
    id: 'bronze',
    minXp: 0,
    nameEn: 'Bronze',
    nameFi: 'Pronssi',
    accentHex: '#CD7F32',
    hasDivisions: true,
  },
  {
    id: 'silver',
    minXp: 400,
    nameEn: 'Silver',
    nameFi: 'Hopea',
    accentHex: '#CBD5E1',
    hasDivisions: true,
  },
  {
    id: 'gold',
    minXp: 1200,
    nameEn: 'Gold',
    nameFi: 'Kulta',
    accentHex: '#F59E0B',
    hasDivisions: true,
  },
  {
    id: 'platinum',
    minXp: 2800,
    nameEn: 'Platinum',
    nameFi: 'Platina',
    accentHex: '#5EEAD4',
    hasDivisions: true,
  },
  {
    id: 'emerald',
    minXp: 5500,
    nameEn: 'Emerald',
    nameFi: 'Smaragdi',
    accentHex: '#10B981',
    hasDivisions: true,
  },
  {
    id: 'crystal',
    minXp: 9500,
    nameEn: 'Crystal',
    nameFi: 'Kristalli',
    accentHex: '#38BDF8',
    hasDivisions: true,
  },
  {
    id: 'master',
    minXp: 16000,
    nameEn: 'Master',
    nameFi: 'Mestari',
    accentHex: '#EF4444',
    hasDivisions: true,
  },
  {
    id: 'champion',
    minXp: 26000,
    nameEn: 'Champion',
    nameFi: 'Tähtikuski',
    accentHex: '#FB7185',
    hasDivisions: true,
  },
  {
    id: 'titan',
    minXp: 42000,
    nameEn: 'Titan',
    nameFi: 'Titaani',
    accentHex: '#FF6B1A',
    hasDivisions: true,
  },
  {
    id: 'legend',
    minXp: 65000,
    nameEn: 'Bensa Legend',
    nameFi: 'Bensalegenda',
    accentHex: '#FACC15',
    hasDivisions: false,
  },
];

export interface BadgeDefinition {
  id: BadgeId;
  nameEn: string;
  nameFi: string;
  descEn: string;
  descFi: string;
  /** 4-Star progressive grind milestones (★ -> ★★ -> ★★★ -> ★★★★) */
  milestones: [number, number, number, number];
  starBonusXp: [number, number, number, number];
  tone: 'amber' | 'emerald' | 'sky' | 'rose' | 'gold' | 'violet';
}

export const BADGE_DEFINITIONS: BadgeDefinition[] = [
  {
    id: 'contributor',
    nameEn: 'Road Contributor',
    nameFi: 'Hintapäivittäjä',
    descEn: 'Verified pump price updates',
    descFi: 'Vahvistettuja hintapäivityksiä',
    milestones: [5, 50, 250, 1000],
    starBonusXp: [35, 150, 500, 2000],
    tone: 'gold',
  },
  {
    id: 'pylon_sniper',
    nameEn: 'Pylon Sniper',
    nameFi: 'Tolppatarkka-ampuja',
    descEn: 'Photo OCR verified scans',
    descFi: 'Kuva-OCR vahvistettuja skannauksia',
    milestones: [1, 25, 100, 500],
    starBonusXp: [40, 180, 550, 1800],
    tone: 'sky',
  },
  {
    id: 'bounty_hunter',
    nameEn: 'Bounty Hunter',
    nameFi: 'Palkkionmetsästäjä',
    descEn: 'Stale (>12h) stations rescued',
    descFi: 'Vanhentuneita (>12 t) asemia pelastettu',
    milestones: [1, 20, 75, 300],
    starBonusXp: [45, 200, 600, 1800],
    tone: 'amber',
  },
  {
    id: 'explorer',
    nameEn: 'Finland Explorer',
    nameFi: 'Suomen kiertäjä',
    descEn: 'Unique Finnish stations updated',
    descFi: 'Eri Suomen asemia päivitetty',
    milestones: [3, 20, 75, 250],
    starBonusXp: [50, 220, 650, 2000],
    tone: 'emerald',
  },
  {
    id: 'mayor',
    nameEn: 'King of the Pump',
    nameFi: 'Aseman kuningas',
    descEn: 'Station crowns currently held',
    descFi: 'Hallussa olevia asemakruunuja',
    milestones: [1, 3, 10, 25],
    starBonusXp: [75, 250, 700, 2200],
    tone: 'gold',
  },
  {
    id: 'troll_slayer',
    nameEn: 'Troll Slayer',
    nameFi: 'Trollintappaja',
    descEn: 'Fake or wrong prices caught',
    descFi: 'Vääriä tai trollihintoja napattu',
    milestones: [1, 10, 50, 200],
    starBonusXp: [40, 160, 500, 1600],
    tone: 'rose',
  },
  {
    id: 'week_warrior',
    nameEn: 'Streak Driver',
    nameFi: 'Putkiajaja',
    descEn: 'Consecutive days updating',
    descFi: 'Peräkkäisiä päivityspäiviä',
    milestones: [3, 10, 30, 100],
    starBonusXp: [60, 220, 750, 2500],
    tone: 'amber',
  },
  {
    id: 'tank_master',
    nameEn: 'Tank Tracker',
    nameFi: 'Tankkausmestari',
    descEn: 'Real fill-ups logged in Garage',
    descFi: 'Kirjattuja tankkauksia Autotallissa',
    milestones: [1, 10, 35, 100],
    starBonusXp: [30, 140, 400, 1200],
    tone: 'violet',
  },
];

export interface DriverProgress {
  xp: number;
  level: number;
  tier: RankTierDefinition;
  division: RankDivision;
  fullTierLabelEn: string;
  fullTierLabelFi: string;
  nextTier: RankTierDefinition | null;
  levelXpIntoCurrent: number;
  levelXpRequired: number;
  levelPercent: number;
  tierPercent: number;
  xpToNextStep: number;
  nextStepLabelEn: string;
  nextStepLabelFi: string;
}

/**
 * Smooth long-term RPG level curve (Levels 1..100).
 * Early levels feel rewarding (Lvl 2 = 100 XP), while high levels scale smoothly
 * all the way past 65,000 XP (Bensa Legend).
 */
export function xpRequiredForLevel(level: number): number {
  if (level <= 1) return 0;
  let total = 0;
  for (let l = 1; l < level; l++) {
    total += Math.round(90 + l * 32 + Math.pow(l, 1.45) * 4);
  }
  return total;
}

export function getDriverProgress(xpInput: number): DriverProgress {
  const xp = Math.max(0, Math.round(xpInput));

  let level = 1;
  while (level < 100 && xp >= xpRequiredForLevel(level + 1)) {
    level += 1;
  }

  const curLevelXp = xpRequiredForLevel(level);
  const nextLevelXp = xpRequiredForLevel(level + 1);
  const levelXpIntoCurrent = xp - curLevelXp;
  const levelXpRequired = Math.max(1, nextLevelXp - curLevelXp);
  const levelPercent = Math.min(100, Math.round((levelXpIntoCurrent / levelXpRequired) * 100));

  let tierIdx = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (xp >= RANK_TIERS[i].minXp) tierIdx = i;
  }
  const tier = RANK_TIERS[tierIdx];
  const nextTier = RANK_TIERS[tierIdx + 1] ?? null;

  let division: RankDivision = null;
  let tierPercent = 100;
  let xpToNextStep = 0;
  let nextStepLabelEn = 'Hall of Fame Crown';
  let nextStepLabelFi = 'Kunniagallerian kruunu';

  if (nextTier) {
    const span = Math.max(1, nextTier.minXp - tier.minXp);
    const into = xp - tier.minXp;
    tierPercent = Math.min(100, Math.round((into / span) * 100));

    if (tier.hasDivisions) {
      const third = span / 3;
      if (into < third) {
        division = 'III';
        xpToNextStep = Math.max(1, Math.ceil(tier.minXp + third - xp));
        nextStepLabelEn = `${tier.nameEn} II`;
        nextStepLabelFi = `${tier.nameFi} II`;
      } else if (into < third * 2) {
        division = 'II';
        xpToNextStep = Math.max(1, Math.ceil(tier.minXp + third * 2 - xp));
        nextStepLabelEn = `${tier.nameEn} I`;
        nextStepLabelFi = `${tier.nameFi} I`;
      } else {
        division = 'I';
        xpToNextStep = Math.max(1, nextTier.minXp - xp);
        nextStepLabelEn = nextTier.hasDivisions ? `${nextTier.nameEn} III` : nextTier.nameEn;
        nextStepLabelFi = nextTier.hasDivisions ? `${nextTier.nameFi} III` : nextTier.nameFi;
      }
    } else {
      xpToNextStep = Math.max(0, nextTier.minXp - xp);
      nextStepLabelEn = nextTier.nameEn;
      nextStepLabelFi = nextTier.nameFi;
    }
  }

  const fullTierLabelEn = division ? `${tier.nameEn} ${division}` : tier.nameEn;
  const fullTierLabelFi = division ? `${tier.nameFi} ${division}` : tier.nameFi;

  return {
    xp,
    level,
    tier,
    division,
    fullTierLabelEn,
    fullTierLabelFi,
    nextTier,
    levelXpIntoCurrent,
    levelXpRequired,
    levelPercent,
    tierPercent,
    xpToNextStep,
    nextStepLabelEn,
    nextStepLabelFi,
  };
}

export interface DriverStats {
  xp: number;
  reportsCount: number;
  weeklyUpdates: number;
  /** Monday of the week that the weekly numbers belong to */
  weeklyResetKey: string;
  streakDays: number;
  lastReportDateIso?: string;
  photoReportsCount: number;
  staleBountiesCount: number;
  trollsFlaggedCount: number;
  fillUpsLoggedCount: number;
  visitedStationIds: string[];
  visitedCities: string[];
  stationUpdateCounts: Record<string, number>;
  weeklyChainsReported: StationBrand[];
  dailyDateKey: string;
  dailyStaleRescues: number;
  dailyPhotoScans: number;
}

export const DEFAULT_DRIVER_STATS: DriverStats = {
  xp: 0,
  reportsCount: 0,
  weeklyUpdates: 0,
  weeklyResetKey: '',
  streakDays: 0,
  photoReportsCount: 0,
  staleBountiesCount: 0,
  trollsFlaggedCount: 0,
  fillUpsLoggedCount: 0,
  visitedStationIds: [],
  visitedCities: [],
  stationUpdateCounts: {},
  weeklyChainsReported: [],
  dailyDateKey: '',
  dailyStaleRescues: 0,
  dailyPhotoScans: 0,
};

/** The streak lives until the end of the day after the last report. */
export function currentStreak(streakDays: number, lastReportDate: string | null | undefined, now = new Date()): number {
  return lastReportDate && daysBetween(lastReportDate, finnishDateKey(now)) <= 1 ? streakDays : 0;
}

/** The server resets its counters at the driver's next report; until then old days and weeks end here. */
export function rollStatsToNow(stats: DriverStats, now = new Date()): DriverStats {
  const today = finnishDateKey(now);
  const week = finnishWeekKey(now);
  return {
    ...stats,
    streakDays: currentStreak(stats.streakDays, stats.lastReportDateIso, now),
    ...(stats.dailyDateKey !== today && { dailyDateKey: today, dailyStaleRescues: 0, dailyPhotoScans: 0 }),
    ...(stats.weeklyResetKey !== week && { weeklyResetKey: week, weeklyUpdates: 0, weeklyChainsReported: [] }),
  };
}

export interface LiveStationMayorRecord extends StationMayor {
  handle: string;
  xp: number;
}

export interface StationMayorStatus {
  mayorHandle: string | null;
  mayorUpdates: number;
  mayorTier: RankTierId;
  isUserMayor: boolean;
  isUnclaimed: boolean;
  userUpdates: number;
  updatesNeededToClaim: number;
}

/** Who holds a station's crown, and how many more reports the driver needs to take it. */
export function getStationMayor(
  mayor: LiveStationMayorRecord | undefined,
  userId: string | null,
  userUpdates: number
): StationMayorStatus {
  const isUserMayor = mayor !== undefined && mayor.reporterId === userId;
  return {
    mayorHandle: mayor?.handle ?? null,
    mayorUpdates: mayor?.updates ?? 0,
    mayorTier: getDriverProgress(mayor?.xp ?? 0).tier.id,
    isUserMayor,
    isUnclaimed: !mayor,
    userUpdates,
    updatesNeededToClaim: isUserMayor ? 0 : Math.max(1, (mayor?.updates ?? 0) - userUpdates + 1),
  };
}

export function countUserHeldCrowns(
  mayors: Record<string, LiveStationMayorRecord>,
  userId: string | null
): number {
  return Object.values(mayors).filter((mayor) => mayor.reporterId === userId).length;
}

export interface BadgeStarProgress {
  badge: BadgeDefinition;
  value: number;
  stars: number; // 0..4
  nextTarget: number | null;
  percentToNext: number;
}

export function getBadgeStarProgress(
  badge: BadgeDefinition,
  stats: DriverStats,
  crownsHeld: number
): BadgeStarProgress {
  let value = 0;
  switch (badge.id) {
    case 'contributor':
      value = stats.reportsCount;
      break;
    case 'pylon_sniper':
      value = stats.photoReportsCount;
      break;
    case 'bounty_hunter':
      value = stats.staleBountiesCount;
      break;
    case 'explorer':
      value = stats.visitedStationIds.length;
      break;
    case 'mayor':
      value = crownsHeld;
      break;
    case 'troll_slayer':
      value = stats.trollsFlaggedCount;
      break;
    case 'week_warrior':
      value = stats.streakDays;
      break;
    case 'tank_master':
      value = stats.fillUpsLoggedCount;
      break;
  }

  let stars = 0;
  for (const m of badge.milestones) {
    if (value >= m) stars += 1;
  }
  const nextTarget = stars < 4 ? badge.milestones[stars] : null;
  const prevTarget = stars > 0 ? badge.milestones[stars - 1] : 0;
  const percentToNext = nextTarget
    ? Math.min(100, Math.round(((value - prevTarget) / Math.max(1, nextTarget - prevTarget)) * 100))
    : 100;

  return { badge, value, stars, nextTarget, percentToNext };
}

export interface QuestItem {
  id: string;
  cycle: 'daily' | 'weekly';
  titleEn: string;
  titleFi: string;
  descEn: string;
  descFi: string;
  current: number;
  target: number;
  rewardXp: number;
  completed: boolean;
}

export function evaluateActiveQuests(stats: DriverStats, now = new Date()): QuestItem[] {
  const dayKey = finnishDateKey(now);
  const weekKey = finnishWeekKey(now);

  const staleId = `daily-stale-${dayKey}`;
  const photoId = `daily-photo-${dayKey}`;
  const chainsId = `weekly-chains-${weekKey}`;
  const grindId = `weekly-grind-${weekKey}`;

  const raw: Omit<QuestItem, 'completed'>[] = [
    {
      id: staleId,
      cycle: 'daily',
      titleEn: 'Stale Rescue',
      titleFi: 'Pelasta vanha asema',
      descEn: 'Refresh 1 station older than 12h',
      descFi: 'Päivitä 1 yli 12 t vanha asema',
      current: Math.min(1, stats.dailyStaleRescues),
      target: 1,
      rewardXp: 90,
    },
    {
      id: photoId,
      cycle: 'daily',
      titleEn: 'Pylon Scout',
      titleFi: 'Tolppakuvaaja',
      descEn: 'Verify 1 station using Photo OCR',
      descFi: 'Vahvista 1 asema kuva-OCR:llä',
      current: Math.min(1, stats.dailyPhotoScans),
      target: 1,
      rewardXp: 75,
    },
    {
      id: chainsId,
      cycle: 'weekly',
      titleEn: 'Chain Sweep',
      titleFi: 'Ketjukierros',
      descEn: 'Update 3 different fuel chains',
      descFi: 'Päivitä 3 eri ketjun asemaa',
      current: Math.min(3, stats.weeklyChainsReported.length),
      target: 3,
      rewardXp: 250,
    },
    {
      id: grindId,
      cycle: 'weekly',
      titleEn: 'Weekly Grinder',
      titleFi: 'Viikon uurastaja',
      descEn: 'Publish 10 price updates this week',
      descFi: 'Julkaise 10 päivitystä tällä viikolla',
      current: Math.min(10, stats.weeklyUpdates),
      target: 10,
      rewardXp: 350,
    },
  ];

  return raw.map((q) => ({
    ...q,
    completed: q.current >= q.target,
  }));
}

interface DriverSnapshot {
  stats: DriverStats;
  crowns: number;
}

/** What changed for the driver between two moments: the good news to celebrate. */
export function describeProgress(before: DriverSnapshot, after: DriverSnapshot, lang: Language, now = new Date()) {
  const fi = lang === 'fi';
  const was = getDriverProgress(before.stats.xp);
  const is = getDriverProgress(after.stats.xp);
  const promoted = is.fullTierLabelEn !== was.fullTierLabelEn;
  const alreadyDone = new Set(
    evaluateActiveQuests(before.stats, now).filter((q) => q.completed).map((q) => q.id)
  );
  const stars = (badge: BadgeDefinition, { stats, crowns }: DriverSnapshot) =>
    getBadgeStarProgress(badge, stats, crowns).stars;

  return {
    leveledUp: is.level > was.level,
    newLevel: is.level,
    promotedTier: promoted ? is.tier.id : undefined,
    promotedLabel: promoted ? (fi ? is.fullTierLabelFi : is.fullTierLabelEn) : undefined,
    completedQuests: evaluateActiveQuests(after.stats, now)
      .filter((q) => q.completed && !alreadyDone.has(q.id))
      .map((q) => (fi ? q.titleFi : q.titleEn)),
    unlockedBadges: BADGE_DEFINITIONS.filter((b) => stars(b, after) > stars(b, before)).map((b) => b.id),
  };
}

export interface LeaderboardDriver {
  id: string;
  handle: string;
  city: string;
  weeklyUpdates: number;
  xp: number;
  streakDays: number;
  avatarDataUrl?: string;
  isCurrentUser?: boolean;
}

export function buildWeeklyLeaderboard(params: {
  scope: 'local' | 'finland';
  userCity: string;
  userHandle: string;
  userAvatar?: string;
  userStats: DriverStats;
  liveDrivers?: LeaderboardDriver[];
  includeCurrentUser?: boolean;
}): LeaderboardDriver[] {
  const {
    scope,
    userCity,
    userHandle,
    userAvatar,
    userStats,
    liveDrivers = [],
    includeCurrentUser = true,
  } = params;

  const seenHandles = new Set<string>(
    includeCurrentUser && userHandle ? [userHandle.toLowerCase()] : []
  );
  const mergedPeers: LeaderboardDriver[] = [];

  for (const live of liveDrivers) {
    if (!live.handle) continue;
    const key = live.handle.toLowerCase();
    if (seenHandles.has(key)) continue;
    seenHandles.add(key);
    mergedPeers.push({ ...live, isCurrentUser: false });
  }

  let peers = mergedPeers;

  if (scope === 'local' && peers.length > 0) {
    const metroCities = new Set(['helsinki', 'espoo', 'vantaa', 'kauniainen']);
    const isMetro = metroCities.has(userCity.toLowerCase());
    const localPeers = peers.filter((d) =>
      isMetro
        ? metroCities.has(d.city.toLowerCase())
        : d.city.toLowerCase() === userCity.toLowerCase()
    );
    peers = localPeers;
  }

  const list =
    includeCurrentUser && userHandle
      ? [
          ...peers,
          {
            id: 'current-driver',
            handle: userHandle,
            city: userCity,
            weeklyUpdates: userStats.weeklyUpdates,
            xp: userStats.xp,
            streakDays: userStats.streakDays,
            avatarDataUrl: userAvatar,
            isCurrentUser: true,
          },
        ]
      : peers;

  return [...list].sort((a, b) => {
    if (b.weeklyUpdates !== a.weeklyUpdates) return b.weeklyUpdates - a.weeklyUpdates;
    return b.xp - a.xp;
  });
}

export function findNearbyStaleBounties(
  evaluated: EvaluatedStation[],
  maxRadiusKm = 25,
  limit = 3
): EvaluatedStation[] {
  const nowMs = Date.now();
  return evaluated
    .filter((e) => {
      if (e.distanceKm > maxRadiusKm) return false;
      if (!e.hasPrice || !e.priceEntry) return true;
      if (e.antiTroll.status === 'suspected_troll') return false;
      const ageHrs = (nowMs - new Date(e.priceEntry.updatedAt).getTime()) / 3_600_000;
      return ageHrs >= 12;
    })
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}
