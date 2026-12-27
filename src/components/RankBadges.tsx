import React, { useId, useState } from 'react';
import {
  Camera,
  Compass,
  Crown,
  Fire,
  GasPump,
  Medal,
  ShieldWarning,
  Star,
  Target,
} from '@phosphor-icons/react';
import type { BadgeId, RankTierId } from '../types/fuel';
import { SERVER_PAYS_BONUS_XP, type BadgeStarProgress } from '../engine/gamification';
import type { Language } from '../i18n/translations';

interface RankCrestProps {
  tier: RankTierId;
  size?: number;
  className?: string;
}

/**
 * 10 handcrafted Clash-of-Clans-inspired progressive metallic shield crests:
 * Bronze -> Silver -> Gold -> Platinum -> Emerald -> Crystal -> Master -> Champion -> Titan -> Legend.
 */
export const RankCrest: React.FC<RankCrestProps> = ({ tier, size = 32, className = '' }) => {
  const uid = useId().replace(/:/g, '');

  const palettes: Record<
    RankTierId,
    { outerA: string; outerB: string; innerA: string; innerB: string; rim: string; gem: string }
  > = {
    bronze: {
      outerA: '#E59B56',
      outerB: '#8C4A1B',
      innerA: '#542B10',
      innerB: '#261206',
      rim: '#F6BE82',
      gem: '#F6BE82',
    },
    silver: {
      outerA: '#F1F5F9',
      outerB: '#64748B',
      innerA: '#334155',
      innerB: '#0F172A',
      rim: '#FFFFFF',
      gem: '#E2E8F0',
    },
    gold: {
      outerA: '#FDE047',
      outerB: '#B45309',
      innerA: '#78350F',
      innerB: '#291504',
      rim: '#FEF08A',
      gem: '#FEF08A',
    },
    platinum: {
      outerA: '#99F6E4',
      outerB: '#0F766E',
      innerA: '#134E4A',
      innerB: '#042F2E',
      rim: '#CCFBF1',
      gem: '#5EEAD4',
    },
    emerald: {
      outerA: '#34D399',
      outerB: '#047857',
      innerA: '#064E3B',
      innerB: '#022C22',
      rim: '#A7F3D0',
      gem: '#34D399',
    },
    crystal: {
      outerA: '#7DD3FC',
      outerB: '#1D4ED8',
      innerA: '#1E3A8A',
      innerB: '#0C1B4D',
      rim: '#E0F2FE',
      gem: '#38BDF8',
    },
    master: {
      outerA: '#F87171',
      outerB: '#7F1D1D',
      innerA: '#271216',
      innerB: '#0D090B',
      rim: '#FECACA',
      gem: '#EF4444',
    },
    champion: {
      outerA: '#FBBF24',
      outerB: '#BE123C',
      innerA: '#4C0519',
      innerB: '#16040A',
      rim: '#FDE68A',
      gem: '#FB7185',
    },
    titan: {
      outerA: '#FF8A3D',
      outerB: '#9A2B04',
      innerA: '#1F1715',
      innerB: '#09090B',
      rim: '#FFD2A6',
      gem: '#FF6B1A',
    },
    legend: {
      outerA: '#FEF08A',
      outerB: '#D97706',
      innerA: '#2B1606',
      innerB: '#09090B',
      rim: '#FFFBEB',
      gem: '#FACC15',
    },
  };

  const p = palettes[tier];
  const hasWings =
    tier === 'emerald' ||
    tier === 'crystal' ||
    tier === 'master' ||
    tier === 'champion' ||
    tier === 'titan' ||
    tier === 'legend';
  const hasSpikes = tier === 'champion' || tier === 'titan' || tier === 'legend';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={`outer-${uid}`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={p.outerA} />
          <stop offset="100%" stopColor={p.outerB} />
        </linearGradient>
        <linearGradient id={`inner-${uid}`} x1="24" y1="9" x2="24" y2="41" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={p.innerA} />
          <stop offset="100%" stopColor={p.innerB} />
        </linearGradient>
      </defs>

      {/* Winged armor flourishes for Emerald through Legend */}
      {hasWings && (
        <g fill={`url(#outer-${uid})`} opacity={tier === 'emerald' || tier === 'crystal' ? '0.78' : '0.95'}>
          <path d="M4.5 13.5L12 16L10.5 24.5L3 19.5L4.5 13.5Z" />
          <path d="M43.5 13.5L36 16L37.5 24.5L45 19.5L43.5 13.5Z" />
        </g>
      )}

      {/* Lower battle blades for Champion, Titan & Legend */}
      {hasSpikes && (
        <g fill={`url(#outer-${uid})`} opacity="0.88">
          <path d="M6.5 26L11.5 27.5L13 33.5L7.5 31L6.5 26Z" />
          <path d="M41.5 26L36.5 27.5L35 33.5L40.5 31L41.5 26Z" />
        </g>
      )}

      {/* Top Crown for Titan & Legend */}
      {tier === 'titan' && (
        <path
          d="M17 9L20 4.5L24 7.5L28 4.5L31 9H17Z"
          fill={`url(#outer-${uid})`}
          stroke={p.rim}
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
      )}
      {tier === 'legend' && (
        <path
          d="M14 9.5L17.5 3L21.5 7L24 2.5L26.5 7L30.5 3L34 9.5H14Z"
          fill={`url(#outer-${uid})`}
          stroke={p.rim}
          strokeWidth="0.85"
          strokeLinejoin="round"
        />
      )}

      {/* Outer Forged Shield */}
      <path
        d="M24 6.5L38 11.4V23.4C38 32.1 32 39 24 42.8C16 39 10 32.1 10 23.4V11.4L24 6.5Z"
        fill={`url(#outer-${uid})`}
        stroke={p.rim}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Recessed Inner Shield */}
      <path
        d="M24 9.8L34.6 13.6V23.1C34.6 30 30 35.3 24 38.5C18 35.3 13.4 30 13.4 23.1V13.6L24 9.8Z"
        fill={`url(#inner-${uid})`}
      />

      {/* Subtle Split Metallic Sheen */}
      <path
        d="M24 9.8L34.6 13.6V23.1C34.6 30 30 35.3 24 38.5V9.8Z"
        fill="#FFFFFF"
        fillOpacity="0.07"
      />

      {/* League-Specific Center Emblem */}
      {tier === 'bronze' && (
        <path
          d="M18 25L24 19L30 25"
          stroke={p.rim}
          strokeWidth="2.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {tier === 'silver' && (
        <g stroke={p.rim} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17.5 22L24 16.5L30.5 22" />
          <path d="M18.5 28L24 23L29.5 28" />
        </g>
      )}

      {tier === 'gold' && (
        <g>
          <path
            d="M24 14.5L26.3 19.3L31.5 20L27.7 23.6L28.7 28.8L24 26.3L19.3 28.8L20.3 23.6L16.5 20L21.7 19.3L24 14.5Z"
            fill={p.rim}
          />
          <path
            d="M18.5 32L24 29.2L29.5 32"
            stroke={p.outerA}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {tier === 'platinum' && (
        <g stroke={p.rim} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17.5 19.5L24 14.5L30.5 19.5" />
          <path d="M17.5 25L24 20L30.5 25" />
          <path d="M18.5 30.5L24 26L29.5 30.5" />
        </g>
      )}

      {tier === 'emerald' && (
        <g>
          <path
            d="M20.5 14.5H27.5L31 19V27.5L27.5 32H20.5L17 27.5V19L20.5 14.5Z"
            fill={p.gem}
            stroke={p.rim}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path
            d="M21.8 18H26.2L28 20.5V26L26.2 28.5H21.8L20 26V20.5L21.8 18Z"
            fill="#ECFDF5"
            fillOpacity="0.45"
          />
        </g>
      )}

      {tier === 'crystal' && (
        <g>
          <path
            d="M24 13.5L31.5 22.5L24 33.5L16.5 22.5L24 13.5Z"
            fill={p.gem}
            stroke={p.rim}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path
            d="M24 13.5L27.5 22.5L24 33.5L20.5 22.5L24 13.5Z"
            fill="#FFFFFF"
            fillOpacity="0.42"
          />
        </g>
      )}

      {tier === 'master' && (
        <g>
          <path
            d="M24 13.5L29 21.5L24 33.5L19 21.5L24 13.5Z"
            fill={p.gem}
            stroke={p.rim}
            strokeWidth="1.2"
          />
          <path
            d="M16.5 23.5H31.5"
            stroke={p.rim}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>
      )}

      {tier === 'champion' && (
        <g>
          <path
            d="M24 14L29.5 19.5L27.5 30.5L24 33.5L20.5 30.5L18.5 19.5L24 14Z"
            fill={p.gem}
            stroke={p.rim}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="22.5" r="2.7" fill="#FEF08A" />
        </g>
      )}

      {tier === 'titan' && (
        <path
          d="M25.8 13.5L17.5 24.5H23.6L22.2 34L30.5 22.5H24.4L25.8 13.5Z"
          fill={p.outerA}
          stroke={p.rim}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      )}

      {tier === 'legend' && (
        <g>
          <path
            d="M24 13.8L26.7 19.3L32.8 20.1L28.3 24.3L29.5 30.3L24 27.3L18.5 30.3L19.7 24.3L15.2 20.1L21.3 19.3L24 13.8Z"
            fill="#FEF08A"
            stroke="#FFFFFF"
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="22.5" r="2.3" fill="#FF6B1A" />
        </g>
      )}
    </svg>
  );
};

interface DriverAvatarProps {
  handle: string;
  avatarDataUrl?: string;
  tier?: RankTierId;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

export const DriverAvatar: React.FC<DriverAvatarProps> = ({
  handle,
  avatarDataUrl,
  tier = 'bronze',
  size = 'md',
}) => {
  const [brokenImage, setBrokenImage] = useState<string | null>(null);
  const initials =
    handle
      .split(/[\s_-]+/)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2) || 'BT';

  const dims =
    size === 'xs'
      ? 'w-6 h-6 text-[12px]'
      : size === 'sm'
      ? 'w-8 h-8 text-[12px]'
      : size === 'lg'
      ? 'w-14 h-14 text-base'
      : 'w-11 h-11 text-sm';

  const ringColor: Record<RankTierId, string> = {
    bronze: 'border-[#CD7F32]/65',
    silver: 'border-slate-300/65',
    gold: 'border-amber-400/75',
    platinum: 'border-teal-300/75',
    emerald: 'border-emerald-400/80',
    crystal: 'border-sky-400/80',
    master: 'border-red-400/80',
    champion: 'border-rose-400/85',
    titan: 'border-[#FF6B1A]/85',
    legend: 'border-yellow-300/90',
  };

  if (avatarDataUrl && avatarDataUrl !== brokenImage) {
    return (
      <img
        src={avatarDataUrl}
        alt={handle}
        width={size === 'lg' ? 64 : size === 'md' ? 44 : size === 'sm' ? 32 : 24}
        height={size === 'lg' ? 64 : size === 'md' ? 44 : size === 'sm' ? 32 : 24}
        decoding="async"
        onError={() => setBrokenImage(avatarDataUrl)}
        className={`${dims} rounded-full object-cover border-2 ${ringColor[tier]} bg-[var(--bg-elevated)] shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-full bg-[var(--accent-primary-soft)] border-2 ${ringColor[tier]} text-[var(--accent-text)] font-telemetry font-bold flex items-center justify-center shrink-0 select-none`}
    >
      {initials}
    </div>
  );
};

const BADGE_ICON_MAP: Record<
  BadgeId,
  React.ComponentType<{ size?: number; weight?: 'duotone' | 'regular' | 'bold' }>
> = {
  contributor: Medal,
  pylon_sniper: Camera,
  bounty_hunter: Target,
  explorer: Compass,
  mayor: Crown,
  troll_slayer: ShieldWarning,
  week_warrior: Fire,
  tank_master: GasPump,
};

const BADGE_TONE_CLASSES = {
  amber: 'text-[var(--accent-text)] bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]/35',
  emerald: 'text-[var(--signal-best)] bg-[var(--signal-best-bg)] border-[var(--signal-best)]/30',
  sky: 'text-[var(--signal-sky)] bg-sky-500/12 border-sky-400/30',
  rose: 'text-[var(--signal-danger)] bg-[var(--signal-danger-bg)] border-[var(--signal-danger)]/30',
  gold: 'text-[var(--signal-gold)] bg-amber-400/12 border-amber-400/35',
  violet: 'text-violet-400 bg-violet-500/12 border-violet-400/30',
};

interface AchievementBadgeTileProps {
  progress: BadgeStarProgress;
  lang: Language;
}

export const AchievementBadgeTile: React.FC<AchievementBadgeTileProps> = ({ progress, lang }) => {
  const { badge, value, stars, nextTarget, percentToNext } = progress;
  const Icon = BADGE_ICON_MAP[badge.id];
  const fi = lang === 'fi';
  const unlocked = stars > 0;

  return (
    <div
      className={`p-2.5 rounded-xl border transition-colors space-y-2 ${
        unlocked
          ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)]'
          : 'bg-[var(--bg-elevated)]/30 border-[var(--border-subtle)] opacity-70'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div
          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
            unlocked
              ? BADGE_TONE_CLASSES[badge.tone]
              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)]'
          }`}
        >
          <Icon size={17} weight={unlocked ? 'duotone' : 'regular'} />
        </div>

        {/* 4-Star Clash-Style Progressive Stars */}
        <div className="flex items-center gap-0.5 pt-0.5" aria-label={fi ? `${stars}/4 tähteä` : `${stars}/4 stars`}>
          {[0, 1, 2, 3].map((idx) => (
            <Star
              key={idx}
              size={11}
              weight={idx < stars ? 'fill' : 'regular'}
              className={idx < stars ? 'text-[var(--signal-gold)]' : 'text-[var(--text-muted)]/45'}
            />
          ))}
        </div>
      </div>

      <div>
        <div className="text-xs font-bold text-[var(--text-primary)] leading-tight truncate">
          {fi ? badge.nameFi : badge.nameEn}
        </div>
        <div className="text-[12px] text-[var(--text-muted)] leading-snug mt-0.5">
          {fi ? badge.descFi : badge.descEn}
        </div>
      </div>

      {/* Live Progress Bar toward Next Star */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[12px] font-telemetry">
          <span className="text-[var(--text-secondary)] font-semibold">
            {nextTarget !== null ? `${value} / ${nextTarget}` : `${value} · MAX`}
          </span>
          {nextTarget !== null && SERVER_PAYS_BONUS_XP && (
            <span className="text-[var(--accent-text)] font-bold">
              +{badge.starBonusXp[stars]} XP
            </span>
          )}
        </div>
        <div className="h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${
              stars === 4 ? 'bg-amber-300' : 'bg-[var(--accent-primary)]'
            }`}
            style={{ width: `${Math.max(value > 0 ? 8 : 0, percentToNext)}%` }}
          />
        </div>
      </div>
    </div>
  );
};
