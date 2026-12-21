import type {
  BadgeId,
  DriverAccount,
  EvaluatedStation,
  RankDivision,
  RankTierId,
  Station,
  StationBrand,
} from '../types/fuel';
import type { Language } from '../i18n/translations';

export interface RankTierDefinition {
  id: RankTierId;
  minXp: number;
  nameEn: string;
  nameFi: string;
  perkEn: string;
  perkFi: string;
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
    perkEn: 'Community reporting unlocked',
    perkFi: 'Hintailmoitukset käytössä',
    accentHex: '#CD7F32',
    hasDivisions: true,
  },
  {
    id: 'silver',
    minXp: 400,
    nameEn: 'Silver',
    nameFi: 'Hopea',
    perkEn: '+5% trust weight on local prices',
    perkFi: '+5 % luottamuspaino lähihinnoille',
    accentHex: '#CBD5E1',
    hasDivisions: true,
  },
  {
    id: 'gold',
    minXp: 1200,
    nameEn: 'Gold',
    nameFi: 'Kulta',
    perkEn: 'Instant auto-publish unlocked',
    perkFi: 'Välitön automaattijulkaisu auki',
    accentHex: '#F59E0B',
    hasDivisions: true,
  },
  {
    id: 'platinum',
    minXp: 2800,
    nameEn: 'Platinum',
    nameFi: 'Platina',
    perkEn: '2× weight on confirming neighbor prices',
    perkFi: '2× paino hintojen vahvistuksissa',
    accentHex: '#5EEAD4',
    hasDivisions: true,
  },
  {
    id: 'emerald',
    minXp: 5500,
    nameEn: 'Emerald',
    nameFi: 'Smaragdi',
    perkEn: '2.5× anti-troll authority + Emerald crest',
    perkFi: '2,5× trollinestovalta + Smaragdivaakuna',
    accentHex: '#10B981',
    hasDivisions: true,
  },
  {
    id: 'crystal',
    minXp: 9500,
    nameEn: 'Crystal',
    nameFi: 'Kristalli',
    perkEn: 'Priority stale-bounty early radar',
    perkFi: 'Etusija vanhentuneiden asemien palkkioihin',
    accentHex: '#38BDF8',
    hasDivisions: true,
  },
  {
    id: 'master',
    minXp: 16000,
    nameEn: 'Master',
    nameFi: 'Mestari',
    perkEn: 'Master insignia shown on every report',
    perkFi: 'Mestarivaakuna jokaisessa ilmoituksessasi',
    accentHex: '#EF4444',
    hasDivisions: true,
  },
  {
    id: 'champion',
    minXp: 26000,
    nameEn: 'Champion',
    nameFi: 'Tähtikuski',
    perkEn: 'District Boss profile ring + top trust',
    perkFi: 'Aluepäällikkö-kehys + huippuluottamus',
    accentHex: '#FB7185',
    hasDivisions: true,
  },
  {
    id: 'titan',
    minXp: 42000,
    nameEn: 'Titan',
    nameFi: 'Titaani',
    perkEn: 'Elite national scout crest + 98 trust',
    perkFi: 'Kansallinen eliittivaakuna + 98 luottamus',
    accentHex: '#FF6B1A',
    hasDivisions: true,
  },
  {
    id: 'legend',
    minXp: 65000,
    nameEn: 'Bensa Legend',
    nameFi: 'Bensalegenda',
    perkEn: 'Hall of Fame Crown · 1,500+ contributions',
    perkFi: 'Kunniagallerian kruunu · 1 500+ päivitystä',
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
  trustScore: number;
  instantAutoPublish: boolean;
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

export function getDriverProgress(xpInput: number, baseTrust = 76): DriverProgress {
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

  const trustBonus = Math.min(23, Math.floor(Math.sqrt(xp) * 0.11));
  const computedTrust = Math.min(99, Math.max(baseTrust, 74 + trustBonus));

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
    trustScore: computedTrust,
    instantAutoPublish: computedTrust >= 85 || xp >= 1200,
  };
}

export interface DriverStats {
  xp: number;
  reportsCount: number;
  weeklyUpdates: number;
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
  dailyUpdates: number;
  dailyStaleRescues: number;
  dailyPhotoScans: number;
  claimedQuestIds: string[];
  communitySavedEur: number;
  unlockedBadges: BadgeId[];
}

export function getTodayDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getWeekDateKey(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - day + 1);
  return d.toISOString().slice(0, 10);
}

export const DEFAULT_DRIVER_STATS: DriverStats = {
  xp: 0,
  reportsCount: 0,
  weeklyUpdates: 0,
  streakDays: 0,
  photoReportsCount: 0,
  staleBountiesCount: 0,
  trollsFlaggedCount: 0,
  fillUpsLoggedCount: 0,
  visitedStationIds: [],
  visitedCities: [],
  stationUpdateCounts: {},
  weeklyChainsReported: [],
  dailyDateKey: getTodayDateKey(),
  dailyUpdates: 0,
  dailyStaleRescues: 0,
  dailyPhotoScans: 0,
  claimedQuestIds: [],
  communitySavedEur: 0,
  unlockedBadges: [],
};

export function hydrateDriverStats(
  account: DriverAccount | null,
  fallback: DriverStats
): DriverStats {
  const today = getTodayDateKey();
  if (!account) {
    return {
      ...DEFAULT_DRIVER_STATS,
      dailyDateKey: today,
    };
  }

  const base: DriverStats = {
    ...DEFAULT_DRIVER_STATS,
    ...fallback,
    visitedStationIds: fallback.visitedStationIds ?? [],
    visitedCities: fallback.visitedCities ?? [],
    stationUpdateCounts: fallback.stationUpdateCounts ?? {},
    weeklyChainsReported: fallback.weeklyChainsReported ?? [],
    claimedQuestIds: fallback.claimedQuestIds ?? [],
    communitySavedEur: fallback.communitySavedEur ?? 0,
    dailyDateKey: today,
    dailyUpdates: fallback.dailyDateKey === today ? fallback.dailyUpdates ?? 0 : 0,
    dailyStaleRescues: fallback.dailyDateKey === today ? fallback.dailyStaleRescues ?? 0 : 0,
    dailyPhotoScans: fallback.dailyDateKey === today ? fallback.dailyPhotoScans ?? 0 : 0,
  };

  const xp = typeof account.xp === 'number' ? account.xp : Math.max(base.xp, account.reportsCount * 42);
  return {
    ...base,
    xp,
    reportsCount: Math.max(base.reportsCount, account.reportsCount),
    weeklyUpdates: account.weeklyUpdates ?? base.weeklyUpdates,
    streakDays: account.streakDays ?? base.streakDays,
    lastReportDateIso: account.lastReportDateIso ?? base.lastReportDateIso,
    photoReportsCount: account.photoReportsCount ?? base.photoReportsCount,
    staleBountiesCount: account.staleBountiesCount ?? base.staleBountiesCount,
    trollsFlaggedCount: account.trollsFlaggedCount ?? base.trollsFlaggedCount,
    visitedStationIds: account.visitedStationIds ?? base.visitedStationIds,
    visitedCities: account.visitedCities ?? base.visitedCities,
    stationUpdateCounts: account.stationUpdateCounts ?? base.stationUpdateCounts,
    communitySavedEur: account.communitySavedEur ?? base.communitySavedEur,
    unlockedBadges: account.unlockedBadges ?? base.unlockedBadges,
  };
}

export interface LiveStationMayorRecord {
  handle: string;
  updates: number;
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

/**
 * Resolves real 30-day King of the Pump / Station Mayor strictly from verified reports.
 * Unreported stations start genuinely unclaimed so the first real driver takes the crown.
 */
export function getStationMayor(
  station: Station,
  userStats: DriverStats,
  userHandle: string,
  liveMayor?: LiveStationMayorRecord | null
): StationMayorStatus {
  const userUpdates = userStats.stationUpdateCounts[station.id] ?? 0;
  const incumbentHandle = liveMayor?.handle ?? null;
  const incumbentUpdates = liveMayor?.updates ?? 0;

  if (
    userUpdates > 0 &&
    (!incumbentHandle ||
      incumbentHandle.toLowerCase() === userHandle.toLowerCase() ||
      userUpdates >= incumbentUpdates)
  ) {
    const userProg = getDriverProgress(userStats.xp);
    return {
      mayorHandle: userHandle,
      mayorUpdates: Math.max(userUpdates, incumbentHandle?.toLowerCase() === userHandle.toLowerCase() ? incumbentUpdates : 0),
      mayorTier: userProg.tier.id,
      isUserMayor: true,
      isUnclaimed: false,
      userUpdates,
      updatesNeededToClaim: 0,
    };
  }

  if (incumbentHandle && incumbentUpdates > 0) {
    const incumbentProg = getDriverProgress(liveMayor?.xp ?? 0);
    return {
      mayorHandle: incumbentHandle,
      mayorUpdates: incumbentUpdates,
      mayorTier: incumbentProg.tier.id,
      isUserMayor: false,
      isUnclaimed: false,
      userUpdates,
      updatesNeededToClaim: Math.max(1, incumbentUpdates - userUpdates + 1),
    };
  }

  return {
    mayorHandle: null,
    mayorUpdates: 0,
    mayorTier: 'bronze',
    isUserMayor: false,
    isUnclaimed: true,
    userUpdates: 0,
    updatesNeededToClaim: 1,
  };
}

export function countUserHeldCrowns(
  stations: Station[],
  userStats: DriverStats,
  liveMayors: Record<string, LiveStationMayorRecord> = {},
  userHandle = ''
): number {
  let crowns = 0;
  for (const [stationId, count] of Object.entries(userStats.stationUpdateCounts)) {
    if (count <= 0) continue;
    const incumbent = liveMayors[stationId];
    if (
      !incumbent ||
      (userHandle && incumbent.handle.toLowerCase() === userHandle.toLowerCase()) ||
      count >= incumbent.updates
    ) {
      crowns += 1;
    }
  }
  void stations;
  return crowns;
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
  claimed: boolean;
}

export function evaluateActiveQuests(stats: DriverStats, now = new Date()): QuestItem[] {
  const dayKey = getTodayDateKey(now);
  const weekKey = getWeekDateKey(now);
  const claimed = new Set(stats.claimedQuestIds);

  const staleId = `daily-stale-${dayKey}`;
  const photoId = `daily-photo-${dayKey}`;
  const chainsId = `weekly-chains-${weekKey}`;
  const grindId = `weekly-grind-${weekKey}`;

  const raw: Omit<QuestItem, 'completed' | 'claimed'>[] = [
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
    claimed: claimed.has(q.id),
  }));
}

export interface ReportXpInput {
  station?: Station;
  gradesCount: number;
  reportedPriceEur?: number;
  localMedianEur?: number;
  photoVerified: boolean;
  gpsVerified: boolean;
  previousUpdatedAtIso?: string;
  currentStats: DriverStats;
  lang: Language;
  now?: Date;
}

export interface ReportXpOutcome {
  totalXp: number;
  isStaleBounty: boolean;
  reasons: string[];
  nextStats: DriverStats;
  leveledUp: boolean;
  newLevel: number;
  promotedTier?: RankTierId;
  promotedLabel?: string;
  newTownUnlocked?: string;
  claimedMayorStation?: string;
  completedQuests: string[];
  newlyUnlockedBadges: BadgeId[];
}

export function awardPriceReportXp(input: ReportXpInput): ReportXpOutcome {
  const {
    station,
    gradesCount,
    reportedPriceEur,
    localMedianEur,
    photoVerified,
    gpsVerified,
    previousUpdatedAtIso,
    currentStats,
    lang,
    now = new Date(),
  } = input;
  const fi = lang === 'fi';
  const reasons: string[] = [];
  const todayKey = getTodayDateKey(now);

  const prevAgeHours = previousUpdatedAtIso
    ? (now.getTime() - new Date(previousUpdatedAtIso).getTime()) / 3_600_000
    : Infinity;
  const isStaleBounty = prevAgeHours >= 12;

  let xp = 18 + Math.max(0, gradesCount - 1) * 10;
  reasons.push(
    gradesCount > 1
      ? fi
        ? `${gradesCount} hintaa (+${xp} XP)`
        : `${gradesCount} grades (+${xp} XP)`
      : fi
      ? `Hintapäivitys (+${xp} XP)`
      : `Price update (+${xp} XP)`
  );

  if (photoVerified) {
    xp += 30;
    reasons.push(fi ? 'Kuva-OCR (+30 XP)' : 'Photo OCR (+30 XP)');
  }
  if (gpsVerified) xp += 5;

  if (isStaleBounty) {
    xp += 35;
    reasons.push(fi ? '2× Vanha asema (+35 XP)' : '2× Stale bounty (+35 XP)');
  }

  // Daily streak
  const lastKey = currentStats.lastReportDateIso?.slice(0, 10);
  let nextStreak = currentStats.streakDays;
  if (!lastKey) {
    nextStreak = Math.max(1, currentStats.streakDays + 1);
  } else if (lastKey !== todayKey) {
    const diffDays = Math.round(
      (new Date(todayKey).getTime() - new Date(lastKey).getTime()) / 86_400_000
    );
    nextStreak = diffDays === 1 ? currentStats.streakDays + 1 : 1;
    if (nextStreak >= 2) {
      xp += 20;
      reasons.push(fi ? `${nextStreak} pv putki (+20 XP)` : `${nextStreak}d streak (+20 XP)`);
    }
  }

  // Finland Explorer Dex: unique station & unique Finnish town unlock!
  const visitedStations = new Set(currentStats.visitedStationIds);
  const visitedCities = new Set(currentStats.visitedCities);
  let newTownUnlocked: string | undefined;

  if (station) {
    if (!visitedStations.has(station.id)) {
      visitedStations.add(station.id);
      xp += 15;
    }
    if (station.city && !visitedCities.has(station.city)) {
      visitedCities.add(station.city);
      newTownUnlocked = station.city;
      xp += 75;
      reasons.push(
        fi ? `Uusi kunta: ${station.city} (+75 XP)` : `New town: ${station.city} (+75 XP)`
      );
    }
  }

  // Station Mayor / King of the Pump turf claim check (unclaimed station = 1st update claims crown!)
  const nextStationCounts = { ...currentStats.stationUpdateCounts };
  let claimedMayorStation: string | undefined;
  if (station) {
    const prevCount = nextStationCounts[station.id] ?? 0;
    const nextCount = prevCount + 1;
    nextStationCounts[station.id] = nextCount;
    if (prevCount === 0 && nextCount >= 1) {
      claimedMayorStation = station.name;
      xp += 100;
      reasons.push(fi ? 'Aseman kuningas! (+100 XP)' : 'Station Crown claimed! (+100 XP)');
    }
  }

  // Weekly chains reported
  const weeklyChains = new Set<StationBrand>(currentStats.weeklyChainsReported);
  if (station) weeklyChains.add(station.brand);

  // Estimate € saved for local community drivers
  let addedCommunitySaved = 0;
  if (
    typeof reportedPriceEur === 'number' &&
    typeof localMedianEur === 'number' &&
    reportedPriceEur < localMedianEur
  ) {
    // Realistic estimate: ~8 nearby drivers filling 45L benefit from a fresh cheap report
    addedCommunitySaved = Number(
      Math.min(45, (localMedianEur - reportedPriceEur) * 45 * 8).toFixed(2)
    );
  } else if (isStaleBounty) {
    addedCommunitySaved = 3.2;
  }

  const sameDay = currentStats.dailyDateKey === todayKey;
  const draftStats: DriverStats = {
    ...currentStats,
    reportsCount: currentStats.reportsCount + gradesCount,
    weeklyUpdates: currentStats.weeklyUpdates + gradesCount,
    streakDays: nextStreak,
    lastReportDateIso: now.toISOString(),
    photoReportsCount: currentStats.photoReportsCount + (photoVerified ? 1 : 0),
    staleBountiesCount: currentStats.staleBountiesCount + (isStaleBounty ? 1 : 0),
    visitedStationIds: Array.from(visitedStations),
    visitedCities: Array.from(visitedCities),
    stationUpdateCounts: nextStationCounts,
    weeklyChainsReported: Array.from(weeklyChains),
    dailyDateKey: todayKey,
    dailyUpdates: (sameDay ? currentStats.dailyUpdates : 0) + gradesCount,
    dailyStaleRescues: (sameDay ? currentStats.dailyStaleRescues : 0) + (isStaleBounty ? 1 : 0),
    dailyPhotoScans: (sameDay ? currentStats.dailyPhotoScans : 0) + (photoVerified ? 1 : 0),
    communitySavedEur: Number((currentStats.communitySavedEur + addedCommunitySaved).toFixed(2)),
  };

  // Auto-claim completed Daily & Weekly Quests!
  const questsAfter = evaluateActiveQuests(draftStats, now);
  const completedQuests: string[] = [];
  const nextClaimed = new Set(draftStats.claimedQuestIds);
  for (const q of questsAfter) {
    if (q.completed && !q.claimed) {
      nextClaimed.add(q.id);
      xp += q.rewardXp;
      completedQuests.push(fi ? `${q.titleFi} (+${q.rewardXp} XP)` : `${q.titleEn} (+${q.rewardXp} XP)`);
    }
  }
  draftStats.claimedQuestIds = Array.from(nextClaimed).slice(-24);

  // Check progressive 4-star badge star-ups!
  const crownsBefore = countUserHeldCrowns([], currentStats);
  const crownsAfter = countUserHeldCrowns([], draftStats);
  const newlyUnlockedBadges: BadgeId[] = [];
  const ownedBadges = new Set<BadgeId>(currentStats.unlockedBadges);

  for (const badge of BADGE_DEFINITIONS) {
    const beforeStars = getBadgeStarProgress(badge, currentStats, crownsBefore).stars;
    const afterStars = getBadgeStarProgress(badge, draftStats, crownsAfter).stars;
    if (afterStars > beforeStars) {
      ownedBadges.add(badge.id);
      newlyUnlockedBadges.push(badge.id);
      for (let s = beforeStars; s < afterStars; s++) {
        xp += badge.starBonusXp[s];
      }
    }
  }

  draftStats.unlockedBadges = Array.from(ownedBadges);

  const before = getDriverProgress(currentStats.xp);
  const after = getDriverProgress(currentStats.xp + xp);
  draftStats.xp = currentStats.xp + xp;

  const divisionChanged =
    after.tier.id !== before.tier.id || after.division !== before.division;

  return {
    totalXp: xp,
    isStaleBounty,
    reasons,
    nextStats: draftStats,
    leveledUp: after.level > before.level,
    newLevel: after.level,
    promotedTier: divisionChanged ? after.tier.id : undefined,
    promotedLabel: divisionChanged ? (fi ? after.fullTierLabelFi : after.fullTierLabelEn) : undefined,
    newTownUnlocked,
    claimedMayorStation,
    completedQuests,
    newlyUnlockedBadges,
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
  const cleanCity = userCity.split(',')[0].trim() || 'Helsinki';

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
    const isMetro = metroCities.has(cleanCity.toLowerCase());
    const localPeers = peers.filter((d) =>
      isMetro
        ? metroCities.has(d.city.toLowerCase())
        : d.city.toLowerCase() === cleanCity.toLowerCase()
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
            city: cleanCity,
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
