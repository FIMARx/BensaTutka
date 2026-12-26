import type { Language } from '../i18n/translations';
import { DEFAULT_DRIVER_STATS, type DriverStats } from './gamification';

export type SocialPlatformId =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'snapchat'
  | 'x'
  | 'facebook'
  | 'threads'
  | 'twitch'
  | 'discord';

export interface SocialPlatformSpec {
  id: SocialPlatformId;
  label: string;
  placeholder: string;
  /** Safe profile URL built from a clean username, or null when copy-only (Discord). */
  buildUrl: (username: string) => string | null;
}

export const SOCIAL_PLATFORMS: SocialPlatformSpec[] = [
  {
    id: 'instagram',
    label: 'Instagram',
    placeholder: 'username',
    buildUrl: (u) => `https://www.instagram.com/${encodeURIComponent(u)}/`,
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    placeholder: 'username',
    buildUrl: (u) => `https://www.tiktok.com/@${encodeURIComponent(u)}`,
  },
  {
    id: 'youtube',
    label: 'YouTube',
    placeholder: 'channel',
    buildUrl: (u) => `https://www.youtube.com/@${encodeURIComponent(u)}`,
  },
  {
    id: 'snapchat',
    label: 'Snapchat',
    placeholder: 'username',
    buildUrl: (u) => `https://www.snapchat.com/add/${encodeURIComponent(u)}`,
  },
  {
    id: 'x',
    label: 'X',
    placeholder: 'username',
    buildUrl: (u) => `https://x.com/${encodeURIComponent(u)}`,
  },
  {
    id: 'facebook',
    label: 'Facebook',
    placeholder: 'username',
    buildUrl: (u) => `https://www.facebook.com/${encodeURIComponent(u)}`,
  },
  {
    id: 'threads',
    label: 'Threads',
    placeholder: 'username',
    buildUrl: (u) => `https://www.threads.net/@${encodeURIComponent(u)}`,
  },
  {
    id: 'twitch',
    label: 'Twitch',
    placeholder: 'username',
    buildUrl: (u) => `https://www.twitch.tv/${encodeURIComponent(u)}`,
  },
  {
    id: 'discord',
    label: 'Discord',
    placeholder: 'username',
    buildUrl: () => null,
  },
];

export const MAX_BIO_LENGTH = 160;
export const MAX_TOWN_LENGTH = 40;
export const MAX_CAR_LABEL_LENGTH = 48;
export const MAX_SOCIALS = 5;

export type DriverSocials = Partial<Record<SocialPlatformId, string>>;

export interface PublicDriverProfile {
  handle: string;
  avatarUrl: string | null;
  xp: number;
  reportsCount: number;
  weeklyUpdates: number;
  streakDays: number;
  goodWeeks: number;
  judgedRight: number;
  judgedWrong: number;
  photoReportsCount: number;
  staleBountiesCount: number;
  trollsFlaggedCount: number;
  stationsCount: number;
  citiesCount: number;
  crownsCount: number;
  finlandRank?: number | null;
  weeklyRank?: number | null;
  memberSince: string;
  bio: string;
  homeTown: string;
  carLabel: string;
  socials: DriverSocials;
  socialsPublic: boolean;
  socialsUnlocked: boolean;
  confirmedChecksNeeded: number;
  isSelf: boolean;
  isBlocked: boolean;
  isHidden: boolean;
}

export interface DriverPageDraft {
  bio: string;
  homeTown: string;
  carLabel: string;
  socials: DriverSocials;
  socialsPublic: boolean;
}

export type DriverReportReason = 'spam' | 'impersonation' | 'offensive' | 'other';

const BIO_LINK_RE = /(https?:\/\/|www\.|\.[a-z]{2,4}\/)/i;
const BAD_SOCIAL_RE = /(https?:\/\/|\/|\s)/i;

export function normalizeSocialHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

export function buildSocialUrl(platform: SocialPlatformId, rawHandle: string): string | null {
  const clean = normalizeSocialHandle(rawHandle);
  if (!clean || BAD_SOCIAL_RE.test(clean)) return null;
  const spec = SOCIAL_PLATFORMS.find((p) => p.id === platform);
  return spec ? spec.buildUrl(clean) : null;
}

export function validateDriverPageDraft(
  draft: DriverPageDraft,
  lang: Language
): { ok: true; clean: DriverPageDraft } | { ok: false; error: string } {
  const fi = lang === 'fi';
  const bio = draft.bio.replace(/[\r\n\t]+/g, ' ').trim();
  const homeTown = draft.homeTown.replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_TOWN_LENGTH);
  const carLabel = draft.carLabel.replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_CAR_LABEL_LENGTH);

  if (bio.length > MAX_BIO_LENGTH) {
    return {
      ok: false,
      error: fi
        ? `Esittelyteksti saa olla enintään ${MAX_BIO_LENGTH} merkkiä.`
        : `Bio must be at most ${MAX_BIO_LENGTH} characters.`,
    };
  }
  if (BIO_LINK_RE.test(bio)) {
    return {
      ok: false,
      error: fi
        ? 'Esittelytekstissä ei voi olla linkkejä. Lisää some-tunnukset alle.'
        : 'Links are not allowed in the bio. Add social handles below instead.',
    };
  }

  const socials: DriverSocials = {};
  let count = 0;
  for (const spec of SOCIAL_PLATFORMS) {
    const raw = draft.socials[spec.id];
    if (!raw) continue;
    const clean = normalizeSocialHandle(raw);
    if (!clean) continue;
    if (BAD_SOCIAL_RE.test(clean) || clean.length > 40) {
      return {
        ok: false,
        error: fi
          ? `${spec.label}: kirjoita pelkkä käyttäjänimi (ei linkkiä tai välilyöntejä).`
          : `${spec.label}: enter only your username (no links or spaces).`,
      };
    }
    count += 1;
    if (count > MAX_SOCIALS) {
      return {
        ok: false,
        error: fi
          ? `Voit lisätä enintään ${MAX_SOCIALS} some-tiliä.`
          : `You can add at most ${MAX_SOCIALS} social accounts.`,
      };
    }
    socials[spec.id] = clean;
  }

  return {
    ok: true,
    clean: {
      bio,
      homeTown,
      carLabel,
      socials,
      socialsPublic: Boolean(draft.socialsPublic),
    },
  };
}

/** Accuracy percentage (0–100) from judged checks, or null until at least one check is judged. */
export function computeDriverAccuracy(judgedRight: number, judgedWrong: number): number | null {
  const total = Math.max(0, judgedRight) + Math.max(0, judgedWrong);
  if (total === 0) return null;
  return Math.round((Math.max(0, judgedRight) / total) * 100);
}

/** Maps safe public counts into the shared DriverStats shape for badge star calculations. */
export function toPublicBadgeStats(profile: PublicDriverProfile): DriverStats {
  const syntheticCities = Array.from({ length: profile.citiesCount }, (_, i) => `c${i}`);
  const syntheticStations = Array.from({ length: profile.stationsCount }, (_, i) => `s${i}`);
  return {
    ...DEFAULT_DRIVER_STATS,
    xp: profile.xp,
    reportsCount: profile.reportsCount,
    weeklyUpdates: profile.weeklyUpdates,
    streakDays: profile.streakDays,
    photoReportsCount: profile.photoReportsCount,
    staleBountiesCount: profile.staleBountiesCount,
    trollsFlaggedCount: profile.trollsFlaggedCount,
    visitedStationIds: syntheticStations,
    visitedCities: syntheticCities,
  };
}

export type PrestigeBadgeTone = 'gold' | 'silver' | 'bronze' | 'emerald' | 'sky' | 'violet';

export interface PrestigeBadge {
  id: string;
  label: string;
  sublabel?: string;
  tone: PrestigeBadgeTone;
  icon: 'trophy' | 'medal' | 'crown' | 'flame' | 'sparkle';
}

/** Computes prestige honor ribbons (Top #1..#100 in Finland, Weekly Top, Crowns, Founding 2026). */
export function computePrestigeBadges(
  profile: PublicDriverProfile,
  lang: Language
): PrestigeBadge[] {
  const fi = lang === 'fi';
  const badges: PrestigeBadge[] = [];

  const fr = profile.finlandRank;
  if (typeof fr === 'number' && fr >= 1) {
    if (fr === 1) {
      badges.push({
        id: 'finland_1',
        label: fi ? '#1 Suomessa' : '#1 in Finland',
        tone: 'gold',
        icon: 'trophy',
      });
    } else if (fr === 2) {
      badges.push({
        id: 'finland_2',
        label: fi ? '#2 Suomessa' : '#2 in Finland',
        tone: 'silver',
        icon: 'medal',
      });
    } else if (fr === 3) {
      badges.push({
        id: 'finland_3',
        label: fi ? '#3 Suomessa' : '#3 in Finland',
        tone: 'bronze',
        icon: 'medal',
      });
    } else if (fr <= 10) {
      badges.push({
        id: 'finland_10',
        label: fi ? 'Top 10 Suomessa' : 'Top 10 Finland',
        sublabel: `#${fr}`,
        tone: 'emerald',
        icon: 'trophy',
      });
    } else if (fr <= 25) {
      badges.push({
        id: 'finland_25',
        label: fi ? 'Top 25 Suomessa' : 'Top 25 Finland',
        sublabel: `#${fr}`,
        tone: 'sky',
        icon: 'medal',
      });
    } else if (fr <= 50) {
      badges.push({
        id: 'finland_50',
        label: fi ? 'Top 50 Suomessa' : 'Top 50 Finland',
        sublabel: `#${fr}`,
        tone: 'violet',
        icon: 'medal',
      });
    } else if (fr <= 100) {
      badges.push({
        id: 'finland_100',
        label: fi ? 'Top 100 Suomessa' : 'Top 100 Finland',
        sublabel: `#${fr}`,
        tone: 'silver',
        icon: 'medal',
      });
    }
  }

  const wr = profile.weeklyRank;
  if (typeof wr === 'number' && wr >= 1) {
    if (wr === 1) {
      badges.push({
        id: 'weekly_1',
        label: fi ? 'Viikon #1' : '#1 This Week',
        tone: 'gold',
        icon: 'flame',
      });
    } else if (wr <= 3) {
      badges.push({
        id: 'weekly_3',
        label: fi ? `Viikon #${wr}` : `#${wr} This Week`,
        tone: 'bronze',
        icon: 'flame',
      });
    } else if (wr <= 10) {
      badges.push({
        id: 'weekly_10',
        label: fi ? 'Viikon Top 10' : 'Top 10 This Week',
        tone: 'sky',
        icon: 'flame',
      });
    }
  }

  if (profile.crownsCount >= 10) {
    badges.push({
      id: 'crowns_legend',
      label: fi ? `Kruunulegenda · ${profile.crownsCount}` : `Crown Legend · ${profile.crownsCount}`,
      tone: 'gold',
      icon: 'crown',
    });
  } else if (profile.crownsCount >= 3) {
    badges.push({
      id: 'crowns_king',
      label: fi ? `Asemakuningas · ${profile.crownsCount}` : `Station King · ${profile.crownsCount}`,
      tone: 'bronze',
      icon: 'crown',
    });
  }

  const joinedYear = new Date(profile.memberSince).getUTCFullYear();
  if (joinedYear === 2026) {
    badges.push({
      id: 'founder_2026',
      label: fi ? 'Perustajakuski 2026' : 'Founding Driver 2026',
      tone: 'violet',
      icon: 'sparkle',
    });
  }

  return badges;
}

export function profileLink(origin: string, handle: string): string {
  return `${origin}/kuski/${encodeURIComponent(handle)}`;
}
