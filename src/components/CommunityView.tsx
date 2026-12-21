import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Camera,
  CheckCircle,
  Clock,
  Compass,
  Crown,
  Fire,
  Heart,
  LockSimple,
  Scroll,
  ShieldCheck,
  SpeakerHigh,
  SpeakerSlash,
  Target,
  Trophy,
} from '@phosphor-icons/react';
import type { DriverAccount, EvaluatedStation, Station } from '../types/fuel';
import {
  BADGE_DEFINITIONS,
  RANK_TIERS,
  buildWeeklyLeaderboard,
  countUserHeldCrowns,
  evaluateActiveQuests,
  findNearbyStaleBounties,
  getBadgeStarProgress,
  getDriverProgress,
  type DriverStats,
  type LeaderboardDriver,
  type LiveStationMayorRecord,
} from '../engine/gamification';
import type { ReporterStandingSummary } from '../engine/moderation';
import { processAvatarImageFile } from '../engine/avatarImage';
import { getCleanStationTitle } from '../engine/stationDisplay';
import { formatEur, formatKm, getPriceFreshness, type Language } from '../i18n/translations';
import { ChainBadge } from './BrandIcons';
import { AchievementBadgeTile, DriverAvatar, RankCrest } from './RankBadges';

interface CommunityViewProps {
  account: DriverAccount | null;
  driverStats: DriverStats;
  userStanding: ReporterStandingSummary;
  allStations: Station[];
  locationLabel: string;
  nearbyEvaluated: EvaluatedStation[];
  liveLeaderboardDrivers?: LeaderboardDriver[];
  liveMayors?: Record<string, LiveStationMayorRecord>;
  soundEnabled: boolean;
  onToggleSound: () => void;
  lang: Language;
  onUploadAvatar: (dataUrl: string) => void;
  onOpenReportForStation: (stationId: string) => void;
  onOpenSettings: () => void;
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  account,
  driverStats,
  userStanding,
  allStations,
  locationLabel,
  nearbyEvaluated,
  liveLeaderboardDrivers = [],
  liveMayors = {},
  soundEnabled,
  onToggleSound,
  lang,
  onUploadAvatar,
  onOpenReportForStation,
  onOpenSettings,
}) => {
  const fi = lang === 'fi';
  const [scope, setScope] = useState<'local' | 'finland'>('local');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handle = account?.handle ?? '';
  const progress = useMemo(
    () => getDriverProgress(driverStats.xp, account?.trustScore ?? 76),
    [driverStats.xp, account?.trustScore]
  );

  const crownsHeld = useMemo(
    () => countUserHeldCrowns(allStations, driverStats, liveMayors, handle),
    [allStations, driverStats, liveMayors, handle]
  );

  const totalFinlandTowns = useMemo(() => {
    const set = new Set<string>();
    for (const s of allStations) {
      if (s.city) set.add(s.city);
    }
    return Math.max(1, set.size);
  }, [allStations]);

  const quests = useMemo(() => evaluateActiveQuests(driverStats), [driverStats]);

  const badgeProgressList = useMemo(
    () =>
      BADGE_DEFINITIONS.map((badge) => getBadgeStarProgress(badge, driverStats, crownsHeld)),
    [driverStats, crownsHeld]
  );
  const totalStarsEarned = badgeProgressList.reduce((sum, b) => sum + b.stars, 0);
  const maxStarsPossible = BADGE_DEFINITIONS.length * 4;

  const bounties = useMemo(
    () => findNearbyStaleBounties(nearbyEvaluated, 25, 3),
    [nearbyEvaluated]
  );

  const leaderboard = useMemo(
    () =>
      buildWeeklyLeaderboard({
        scope,
        userCity: locationLabel,
        userHandle: handle,
        userAvatar: account?.avatarDataUrl,
        userStats: driverStats,
        liveDrivers: liveLeaderboardDrivers,
        includeCurrentUser: Boolean(account),
      }),
    [scope, locationLabel, handle, account, driverStats, liveLeaderboardDrivers]
  );

  const userRankPos = account ? leaderboard.findIndex((d) => d.isCurrentUser) + 1 : 0;
  const cleanCity = locationLabel.split(',')[0].trim() || 'Helsinki';

  const handleAvatarPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await processAvatarImageFile(file, 160);
      onUploadAvatar(dataUrl);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Section 1: Driver Rank Crest, Avatar Upload, 10-League Ladder & Impact */}
      <section className="px-4 py-4 space-y-3.5">
        {account ? (
          <>
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    title={fi ? 'Vaihda profiilikuva' : 'Upload profile photo'}
                    className="relative group rounded-full cursor-pointer block"
                  >
                    <DriverAvatar
                      handle={account.handle}
                      avatarDataUrl={account.avatarDataUrl}
                      tier={progress.tier.id}
                      size="lg"
                    />
                    <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--text-primary)] group-hover:bg-[var(--accent-primary)] group-hover:text-white group-hover:border-[var(--accent-primary)] transition-colors">
                      <Camera size={12} weight="bold" />
                    </span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarPicked}
                    className="hidden"
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-[16px] font-bold text-[var(--text-primary)] truncate">
                      {account.handle}
                    </h2>
                    <span className="font-telemetry text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] shrink-0">
                      LVL {progress.level}
                    </span>
                  </div>
                  <div
                    className="text-xs font-bold mt-0.5"
                    style={{ color: progress.tier.accentHex }}
                  >
                    {fi ? progress.fullTierLabelFi : progress.fullTierLabelEn}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-pressed={soundEnabled}
                  title={
                    soundEnabled
                      ? fi
                        ? 'XP-äänet päällä'
                        : 'XP chime & haptics on'
                      : fi
                      ? 'XP-äänet pois'
                      : 'XP chime muted'
                  }
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {soundEnabled ? (
                    <SpeakerHigh size={15} weight="duotone" className="text-[var(--accent-primary)]" />
                  ) : (
                    <SpeakerSlash size={15} weight="regular" />
                  )}
                </button>
                <RankCrest tier={progress.tier.id} size={46} />
              </div>
            </div>

            {/* XP Bar toward Next Sub-Division / League */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-telemetry font-bold text-[var(--text-primary)]">
                  {progress.xp.toLocaleString(fi ? 'fi-FI' : 'en-US')} XP
                </span>
                <span className="text-[var(--text-muted)]">
                  {progress.xpToNextStep > 0
                    ? fi
                      ? `${progress.xpToNextStep.toLocaleString('fi-FI')} XP → ${progress.nextStepLabelFi}`
                      : `${progress.xpToNextStep.toLocaleString('en-US')} XP → ${progress.nextStepLabelEn}`
                    : fi
                    ? 'Bensalegenda saavutettu'
                    : 'Bensa Legend achieved'}
                </span>
              </div>

              <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden border border-[var(--border-subtle)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[var(--accent-primary)] to-amber-400 transition-all duration-500"
                  style={{ width: `${Math.max(6, progress.tierPercent)}%` }}
                />
              </div>
            </div>

            {/* 3-Column Flat Telemetry Strip */}
            <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] pt-0.5">
              <div className="pr-3">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {fi ? 'Tämä viikko' : 'This week'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
                  #{userRankPos} · {driverStats.weeklyUpdates}
                </div>
              </div>
              <div className="px-3">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {fi ? 'Päivitysputki' : 'Streak'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--accent-primary)] mt-0.5 inline-flex items-center gap-1">
                  <Fire size={13} weight="duotone" />
                  <span>
                    {driverStats.streakDays} {fi ? 'pv' : 'd'}
                  </span>
                </div>
              </div>
              <div className="pl-3">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {fi ? 'Luottamus' : 'Trust'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--signal-best)] mt-0.5">
                  {progress.trustScore}/100
                </div>
              </div>
            </div>

            {/* Account Standing Warning / Restriction Notice (if user received false-report strikes) */}
            {userStanding.level !== 'good' && (
              <div
                role="alert"
                className={`px-3 py-2.5 rounded-lg border text-xs space-y-0.5 ${
                  userStanding.level === 'restricted'
                    ? 'bg-[var(--signal-danger-bg)] border-[var(--signal-danger-border)] text-[var(--signal-danger)]'
                    : 'bg-[var(--signal-warn-bg)] border-[var(--signal-warn-border)] text-[var(--signal-warn)]'
                }`}
              >
                <div className="font-bold">{userStanding.title}</div>
                <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
                  {userStanding.message}
                </div>
              </div>
            )}

            {/* Community Impact Callout ("€ Saved Together") */}
            {driverStats.communitySavedEur > 0 && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <Heart size={14} weight="duotone" className="text-[var(--signal-best)] shrink-0" />
                  <span>
                    {fi ? 'Päivityksesi säästivät kuskeille' : 'Your updates saved drivers'}
                  </span>
                </span>
                <span className="font-telemetry font-extrabold text-[var(--signal-best)] shrink-0">
                  ~{formatEur(driverStats.communitySavedEur, lang)}
                </span>
              </div>
            )}

            {/* Functional League Perk Pill */}
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs border ${
                progress.instantAutoPublish
                  ? 'bg-[var(--signal-best-bg)] border-[var(--signal-best)]/25 text-[var(--signal-best)] font-semibold'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {progress.instantAutoPublish ? (
                <ShieldCheck size={15} weight="duotone" className="shrink-0" />
              ) : (
                <LockSimple size={14} weight="bold" className="shrink-0 text-[var(--text-muted)]" />
              )}
              <span className="leading-snug">
                {progress.instantAutoPublish
                  ? fi
                    ? 'Välitön julkaisu auki — päivityksesi näkyvät heti'
                    : 'Instant auto-publish unlocked — updates go live right away'
                  : fi
                  ? `${Math.max(0, 1200 - progress.xp).toLocaleString('fi-FI')} XP Kulta-liigaan → välitön julkaisu`
                  : `${Math.max(0, 1200 - progress.xp).toLocaleString('en-US')} XP to Gold League → instant auto-publish`}
              </span>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[17px] font-bold tracking-tight text-[var(--text-primary)]">
                  {fi ? 'BensaTutka-liiga' : 'BensaTutka League'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                  {fi
                    ? 'Kirjaudu sisään kerätäksesi XP:tä hintapäivityksistä, noustaksesi 10 liigassa ja valloittaaksesi asemakruunuja.'
                    : 'Sign in to earn XP from price updates, climb all 10 leagues, upload a profile photo, and claim Station Crowns.'}
                </p>
              </div>
              <div className="shrink-0">
                <RankCrest tier="legend" size={44} />
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              className="w-full h-10 px-4 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors cursor-pointer"
            >
              {fi ? 'Kirjaudu sisään tai luo tili' : 'Sign in or create account'}
            </button>
          </div>
        )}

        {/* Full 10-League Clash-Style Metallic Crest Ladder (2 rows of 5) */}
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
            <span className="font-semibold text-[var(--text-secondary)]">
              {fi ? '10 liigaa (III–I → Bensalegenda)' : '10 Leagues (III–I → Bensa Legend)'}
            </span>
            <span className="font-telemetry">65k XP</span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {RANK_TIERS.map((tier) => {
              const reached = Boolean(account) && progress.xp >= tier.minXp;
              const current = Boolean(account) && progress.tier.id === tier.id;
              const xpTag =
                tier.minXp >= 1000
                  ? `${tier.minXp % 1000 === 0 ? tier.minXp / 1000 : (tier.minXp / 1000).toFixed(1)}k`
                  : String(tier.minXp);
              return (
                <div
                  key={tier.id}
                  title={`${fi ? tier.nameFi : tier.nameEn} (${tier.minXp.toLocaleString()} XP) — ${
                    fi ? tier.perkFi : tier.perkEn
                  }`}
                  className={`flex flex-col items-center py-1.5 px-1 rounded-lg border transition-colors ${
                    current
                      ? 'bg-[var(--bg-elevated)] border-[var(--accent-primary)]/70'
                      : reached
                      ? 'bg-[var(--bg-elevated)]/35 border-[var(--border-subtle)]'
                      : !account
                      ? 'bg-[var(--bg-elevated)]/30 border-[var(--border-subtle)]/70'
                      : 'border-transparent opacity-38 grayscale'
                  }`}
                >
                  <RankCrest tier={tier.id} size={24} />
                  <span className="text-[9.5px] font-semibold text-[var(--text-primary)] mt-1 truncate max-w-full">
                    {fi ? tier.nameFi : tier.nameEn === 'Bensa Legend' ? 'Legend' : tier.nameEn}
                  </span>
                  <span className="font-telemetry text-[9px] text-[var(--text-muted)] leading-none mt-0.5">
                    {xpTag}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2: Daily & Weekly Quests (signed-in drivers) */}
      {account && (
        <section className="px-4 py-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Scroll size={16} weight="duotone" className="text-amber-300" />
            <h3 className="text-sm font-bold">
              {fi ? 'Päivä- ja viikkotehtävät' : 'Daily & Weekly Quests'}
            </h3>
          </div>
          <span className="font-telemetry text-[11px] font-semibold text-[var(--text-muted)]">
            {quests.filter((q) => q.completed).length}/{quests.length}
          </span>
        </div>

        <div className="space-y-2">
          {quests.map((q) => {
            const pct = Math.min(100, Math.round((q.current / q.target) * 100));
            return (
              <div
                key={q.id}
                className={`p-2.5 rounded-xl border transition-colors ${
                  q.completed
                    ? 'bg-[var(--signal-best-bg)]/55 border-[var(--signal-best)]/25'
                    : 'bg-[var(--bg-elevated)]/55 border-[var(--border-subtle)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider shrink-0 ${
                        q.cycle === 'daily'
                          ? 'bg-sky-500/15 text-sky-400'
                          : 'bg-amber-400/15 text-amber-300'
                      }`}
                    >
                      {q.cycle === 'daily' ? (fi ? 'Päivä' : 'Daily') : fi ? 'Viikko' : 'Weekly'}
                    </span>
                    <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {fi ? q.titleFi : q.titleEn}
                    </span>
                  </div>

                  <span
                    className={`font-telemetry text-[11px] font-extrabold shrink-0 ${
                      q.completed ? 'text-[var(--signal-best)]' : 'text-[var(--accent-primary)]'
                    }`}
                  >
                    {q.completed ? (fi ? '✓ Valmis' : '✓ Done') : `+${q.rewardXp} XP`}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-[var(--text-muted)]">
                  <span className="truncate">{fi ? q.descFi : q.descEn}</span>
                  <span className="font-telemetry font-semibold shrink-0">
                    {q.current}/{q.target}
                  </span>
                </div>

                <div className="h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden mt-1.5">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      q.completed ? 'bg-[var(--signal-best)]' : 'bg-[var(--accent-primary)]'
                    }`}
                    style={{ width: `${Math.max(q.current > 0 ? 10 : 0, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* Section 3: Finland Explorer Dex & Pump Crowns (signed-in drivers) */}
      {account && (
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Compass size={16} weight="duotone" className="text-[var(--signal-best)]" />
            <h3 className="text-sm font-bold">
              {fi ? 'Suomen karttavalloitus' : 'Finland Explorer Dex'}
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-[var(--signal-best)]">
            {fi ? '+75 XP uusi kunta' : '+75 XP new town'}
          </span>
        </div>

        <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)]">
          <div className="pr-3">
            <div className="text-[11px] text-[var(--text-muted)]">
              {fi ? 'Asemia' : 'Stations'}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
              {driverStats.visitedStationIds.length}
              <span className="text-[11px] font-normal text-[var(--text-muted)]">
                /{allStations.length.toLocaleString(fi ? 'fi-FI' : 'en-US')}
              </span>
            </div>
          </div>
          <div className="px-3">
            <div className="text-[11px] text-[var(--text-muted)]">
              {fi ? 'Kuntia' : 'Towns'}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--signal-best)] mt-0.5">
              {driverStats.visitedCities.length}
              <span className="text-[11px] font-normal text-[var(--text-muted)]">
                /{totalFinlandTowns}
              </span>
            </div>
          </div>
          <div className="pl-3">
            <div className="text-[11px] text-[var(--text-muted)]">
              {fi ? 'Kruunuja' : 'Crowns'}
            </div>
            <div className="font-telemetry text-sm font-bold text-amber-300 mt-0.5 inline-flex items-center gap-1">
              <Crown size={13} weight="fill" />
              <span>{crownsHeld}</span>
            </div>
          </div>
        </div>

        {driverStats.visitedCities.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {driverStats.visitedCities.slice(0, 10).map((city) => (
              <span
                key={city}
                className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)]"
              >
                {city}
              </span>
            ))}
            {driverStats.visitedCities.length > 10 && (
              <span className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[11px] font-telemetry text-[var(--text-muted)]">
                +{driverStats.visitedCities.length - 10}
              </span>
            )}
          </div>
        )}
      </section>
      )}

      {/* Section 4: 2× XP Stale Bounties Nearby */}
      <section className="px-4 py-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Target size={16} weight="duotone" className="text-[var(--accent-primary)]" />
            <h3 className="text-sm font-bold">
              {fi ? '2× XP Palkkioasemat lähellä' : '2× XP Stale Bounties Nearby'}
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-[var(--accent-primary)]">
            {fi ? 'Päivitä & tienaa' : 'Update to earn'}
          </span>
        </div>

        {bounties.length > 0 ? (
          <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 overflow-hidden">
            {bounties.map((item) => {
              const freshness =
                item.hasPrice && item.priceEntry
                  ? getPriceFreshness(item.priceEntry.updatedAt, lang)
                  : null;
              return (
                <button
                  key={item.station.id}
                  type="button"
                  onClick={() => onOpenReportForStation(item.station.id)}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ChainBadge brand={item.station.brand} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {getCleanStationTitle(item.station)}
                      </div>
                      <div className="inline-flex items-center gap-1 text-[11px] text-[var(--signal-warn)] font-medium">
                        <Clock size={11} weight="bold" />
                        <span>
                          {freshness ? freshness.relative : fi ? 'Ei hintaa vielä' : 'No price yet'} ·{' '}
                          {formatKm(item.distanceKm, lang)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span className="font-telemetry text-[11px] font-extrabold px-2 py-1 rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border border-[var(--accent-primary)]/30 shrink-0 whitespace-nowrap">
                    +53 XP
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-[var(--signal-best-bg)] text-xs text-[var(--signal-best)] font-medium">
            <CheckCircle size={15} weight="duotone" />
            <span>
              {fi
                ? 'Kaikki lähiasemat on päivitetty tuoreeltaan!'
                : 'All nearby stations are freshly updated!'}
            </span>
          </div>
        )}
      </section>

      {/* Section 5: Weekly Leaderboard with Green Top-3 Promotion Zone */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Trophy size={16} weight="duotone" className="text-amber-400" />
            <h3 className="text-sm font-bold">
              {fi ? 'Viikon aktiivisimmat' : 'Weekly Leaderboard'}
            </h3>
          </div>

          <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setScope('local')}
              className={`px-2.5 h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                scope === 'local'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                  : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {cleanCity}
            </button>
            <button
              type="button"
              onClick={() => setScope('finland')}
              className={`px-2.5 h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                scope === 'finland'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                  : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {fi ? 'Suomi' : 'Finland'}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-1.5 bg-[var(--signal-best-bg)]/60 border-b border-[var(--signal-best)]/20 text-[10.5px] font-bold text-[var(--signal-best)]">
            <span className="inline-flex items-center gap-1">
              <ArrowUp size={11} weight="bold" />
              <span>{fi ? 'Top 3 nousualue · bonus-XP sunnuntaina' : 'Top 3 promotion zone · Sunday bonus XP'}</span>
            </span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {leaderboard.length === 0 ? (
              <div className="px-4 py-6 text-center space-y-1">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {fi ? 'Ei päivityksiä vielä tällä viikolla' : 'No updates yet this week'}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {fi
                    ? 'Ilmoita ensimmäinen tolppahinta ja nappaa viikon #1-sija.'
                    : 'Report the first pump sign price to claim #1 on this week’s board.'}
                </p>
              </div>
            ) : (
              leaderboard.slice(0, 8).map((drv, idx) => {
                const rank = idx + 1;
                const drvProgress = getDriverProgress(drv.xp);
                const rankColor =
                  rank === 1
                    ? 'text-amber-300'
                    : rank === 2
                    ? 'text-slate-300'
                    : rank === 3
                    ? 'text-amber-500'
                    : 'text-[var(--text-muted)]';

                return (
                  <React.Fragment key={drv.id}>
                    <div
                      className={`flex items-center justify-between gap-2.5 px-3 py-2.5 ${
                        drv.isCurrentUser
                          ? 'bg-[var(--accent-primary-soft)]/55 border-l-2 border-l-[var(--accent-primary)]'
                          : rank <= 3
                          ? 'bg-[var(--signal-best-bg)]/18'
                          : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`font-telemetry text-xs font-extrabold w-5 text-center shrink-0 ${rankColor}`}
                        >
                          #{rank}
                        </span>
                        <DriverAvatar
                          handle={drv.handle}
                          avatarDataUrl={drv.avatarDataUrl}
                          tier={drvProgress.tier.id}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                              {drv.handle}
                            </span>
                            {drv.isCurrentUser && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent-primary)] text-white">
                                {fi ? 'Sinä' : 'You'}
                              </span>
                            )}
                            <RankCrest tier={drvProgress.tier.id} size={17} />
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {fi ? drvProgress.fullTierLabelFi : drvProgress.fullTierLabelEn} ·{' '}
                            <span className="font-telemetry">
                              {drv.xp.toLocaleString(fi ? 'fi-FI' : 'en-US')} XP
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-telemetry text-sm font-extrabold text-[var(--text-primary)]">
                          {drv.weeklyUpdates}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {fi ? 'tällä vk' : 'this wk'}
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Section 6: 4-Star Progressive Badges Trophy Case */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">
            {fi ? 'Tähtisaavutukset (4 tasoa)' : 'Progressive Badges (4 Stars)'}
          </h3>
          <span className="font-telemetry text-xs font-semibold text-amber-300">
            ★ {totalStarsEarned}/{maxStarsPossible}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {badgeProgressList.map((bp) => (
            <AchievementBadgeTile key={bp.badge.id} progress={bp} lang={lang} />
          ))}
        </div>
      </section>
    </div>
  );
};
