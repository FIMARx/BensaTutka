import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  CaretRight,
  ChatCircleDots,
  CheckCircle,
  Clock,
  Compass,
  Crown,
  Fire,
  Scroll,
  SpeakerHigh,
  SpeakerSlash,
  Target,
  Trophy,
  UserCircle,
} from '@phosphor-icons/react';
import type { DriverAccount, EvaluatedStation, FuelType, Station } from '../types/fuel';
import {
  BADGE_DEFINITIONS,
  RANK_TIERS,
  buildWeeklyLeaderboard,
  findNearbyStaleBounties,
  getBadgeStarProgress,
  getDriverProgress,
  leagueTier,
  type DriverStats,
  type LeaderboardDriver,
} from '../engine/gamification';
import type { ReporterStandingSummary } from '../engine/moderation';
import { describeWeeklyTask, type WeeklyTask } from '../engine/points';
import { getCleanStationTitle } from '../engine/stationDisplay';
import { useAvatarPicker } from '../hooks/useAvatarPicker';
import { formatKm, getPriceFreshness, type Language } from '../i18n/translations';
import {
  formatLeagueCountdown,
  type AreaBoardRow,
  type MyLeagueSnapshot,
} from '../engine/leagues';
import { computeTownFreshness } from '../engine/townFreshness';
import { fetchBlockedHandles } from '../services/driverProfileDb';
import { fetchAreaBoard, fetchMyLeague, setAreaBoardOptIn } from '../services/leaguesDb';
import { ChainBadge } from './BrandIcons';
import { LoungeChatView } from './LoungeChatView';
import { AchievementBadgeTile, DriverAvatar, RankCrest } from './RankBadges';

const BOUNTY_RADIUS_KM = 25;

interface CommunityViewProps {
  account: DriverAccount | null;
  fuelType: FuelType;
  driverStats: DriverStats;
  userStanding: ReporterStandingSummary;
  allStations: Station[];
  nearbyEvaluated: EvaluatedStation[];
  liveLeaderboardDrivers: LeaderboardDriver[];
  weeklyTasks: WeeklyTask[];
  crownsHeld: number;
  /** Until then no station is known to be without a price */
  pricesLoaded: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  lang: Language;
  onChangeAvatar: (image: Blob) => Promise<void>;
  onOpenReportForStation: (stationId: string) => void;
  onOpenPoints: () => void;
  onOpenDriverProfile?: (handle: string) => void;
  onOpenTown?: (slug: string) => void;
  onSelectStation?: (stationId: string) => void;
  onNotify?: (fiText: string, enText: string) => void;
  onSignIn: () => void;
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  account,
  fuelType,
  driverStats,
  userStanding,
  allStations,
  nearbyEvaluated,
  liveLeaderboardDrivers,
  weeklyTasks,
  crownsHeld,
  pricesLoaded,
  soundEnabled,
  onToggleSound,
  lang,
  onChangeAvatar,
  onOpenReportForStation,
  onOpenPoints,
  onOpenDriverProfile,
  onOpenTown,
  onSelectStation,
  onNotify,
  onSignIn,
}) => {
  const fi = lang === 'fi';
  const avatar = useAvatarPicker(onChangeAvatar, lang);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sectionTab, setSectionTab] = useState<'league' | 'lounge'>('league');
  const [blockedSet, setBlockedSet] = useState<Set<string>>(() => new Set());
  const [boardTab, setBoardTab] = useState<'group' | 'town' | 'country'>(account ? 'group' : 'country');
  const [myLeague, setMyLeague] = useState<MyLeagueSnapshot | null>(null);
  const [townBoard, setTownBoard] = useState<AreaBoardRow[]>([]);
  const [optInBusy, setOptInBusy] = useState(false);

  const currentTown = useMemo(() => nearbyEvaluated[0]?.station.city ?? '', [nearbyEvaluated]);
  const townFreshness = useMemo(
    () => (currentTown ? computeTownFreshness(nearbyEvaluated, currentTown) : null),
    [nearbyEvaluated, currentTown]
  );
  const countdown = useMemo(() => formatLeagueCountdown(new Date(), lang), [lang]);

  useEffect(() => {
    if (!account) {
      setBlockedSet(new Set());
      setMyLeague(null);
      setBoardTab('country');
      return;
    }
    let active = true;
    void fetchBlockedHandles()
      .then((handles) => {
        if (active) setBlockedSet(new Set(handles.map((h) => h.toLowerCase())));
      })
      .catch(() => {});
    void fetchMyLeague()
      .then((snap) => {
        if (active) setMyLeague(snap);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [account?.id]);

  useEffect(() => {
    if (boardTab !== 'town' || !currentTown) return;
    let active = true;
    void fetchAreaBoard('town', currentTown)
      .then((rows) => {
        if (active) setTownBoard(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [boardTab, currentTown]);

  const handleToggleTownOptIn = async () => {
    if (!myLeague || optInBusy) return;
    setOptInBusy(true);
    const next = !myLeague.areaBoardOptIn;
    const ok = await setAreaBoardOptIn(next);
    setOptInBusy(false);
    if (ok) {
      setMyLeague((prev) => (prev ? { ...prev, areaBoardOptIn: next } : prev));
      if (currentTown) {
        void fetchAreaBoard('town', currentTown)
          .then(setTownBoard)
          .catch(() => {});
      }
    }
  };

  const handle = account?.handle ?? '';
  const progress = useMemo(() => getDriverProgress(driverStats.xp), [driverStats.xp]);

  const totalFinlandTowns = useMemo(() => {
    const set = new Set<string>();
    for (const s of allStations) {
      if (s.city) set.add(s.city);
    }
    return Math.max(1, set.size);
  }, [allStations]);

  const badgeProgressList = useMemo(
    () =>
      BADGE_DEFINITIONS.map((badge) => getBadgeStarProgress(badge, driverStats, crownsHeld)),
    [driverStats, crownsHeld]
  );
  const totalStarsEarned = badgeProgressList.reduce((sum, b) => sum + b.stars, 0);
  const maxStarsPossible = BADGE_DEFINITIONS.length * 4;

  const bounties = useMemo(
    () => findNearbyStaleBounties(nearbyEvaluated, BOUNTY_RADIUS_KM, 3),
    [nearbyEvaluated]
  );
  const hasStationsNearby = nearbyEvaluated.some((e) => e.distanceKm <= BOUNTY_RADIUS_KM);

  const leaderboard = useMemo(() => {
    const raw = buildWeeklyLeaderboard({
      userHandle: handle,
      userAvatar: account?.avatarDataUrl,
      userStats: driverStats,
      liveDrivers: liveLeaderboardDrivers,
      includeCurrentUser: Boolean(account),
    });
    if (blockedSet.size === 0) return raw;
    return raw.filter((drv) => drv.isCurrentUser || !blockedSet.has(drv.handle.toLowerCase()));
  }, [handle, account, driverStats, liveLeaderboardDrivers, blockedSet]);

  const userRankPos = account ? leaderboard.findIndex((d) => d.isCurrentUser) + 1 : 0;

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Top switcher: League vs Driver Lounge (Bensabaari) */}
      <div className="px-4 pt-2 wide:pt-1 pb-2">
        <div
          role="tablist"
          aria-label={fi ? 'Kuskien näkymä' : 'Drivers section'}
          className="grid grid-cols-2 p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'league'}
            onClick={() => setSectionTab('league')}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              sectionTab === 'league'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]'
                : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Trophy size={15} weight="duotone" className="text-[var(--signal-gold)]" />
            <span>{fi ? 'Liiga' : 'League'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'lounge'}
            onClick={() => setSectionTab('lounge')}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              sectionTab === 'lounge'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]'
                : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ChatCircleDots size={15} weight="duotone" className="text-[var(--accent-text)]" />
            <span>{fi ? 'Bensabaari' : 'Lounge'}</span>
          </button>
        </div>
      </div>

      {sectionTab === 'lounge' ? (
        <LoungeChatView
          account={account}
          fuelType={fuelType}
          nearbyEvaluated={nearbyEvaluated}
          lang={lang}
          onOpenDriverProfile={onOpenDriverProfile}
          onSelectStation={onSelectStation}
          onSignIn={onSignIn}
          onNotify={onNotify}
        />
      ) : (
        <>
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
                    disabled={avatar.busy}
                    title={fi ? 'Vaihda profiilikuva' : 'Upload profile photo'}
                    className="relative group rounded-full cursor-pointer block"
                  >
                    <DriverAvatar
                      handle={account.handle}
                      avatarDataUrl={account.avatarDataUrl}
                      tier={progress.tier.id}
                      size="lg"
                    />
                    <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--text-primary)] group-hover:bg-[var(--accent-primary)] group-hover:text-[var(--on-accent)] group-hover:border-[var(--accent-primary)] transition-colors">
                      <Camera size={12} weight="bold" />
                    </span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void avatar.pick(e)}
                    className="hidden"
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <h2 className="text-[16px] font-bold text-[var(--text-primary)] truncate">
                      {account.handle}
                    </h2>
                    <span className="font-telemetry text-[12px] font-extrabold px-1.5 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--accent-text)] shrink-0">
                      LVL {progress.level}
                    </span>
                  </div>
                  <div
                    className="text-xs font-bold mt-0.5 text-[var(--text-secondary)]"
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
                    <SpeakerHigh size={15} weight="duotone" className="text-[var(--accent-text)]" />
                  ) : (
                    <SpeakerSlash size={15} weight="regular" />
                  )}
                </button>
                <RankCrest tier={progress.tier.id} size={46} />
              </div>
            </div>

            {avatar.error && (
              <p role="alert" className="text-[12px] text-[var(--signal-danger)] leading-snug">
                {avatar.error}
              </p>
            )}

            {/* XP Bar toward Next Sub-Division / League */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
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

              <div className="flex items-center justify-between gap-2 pt-0.5">
                {onOpenDriverProfile ? (
                  <button
                    type="button"
                    onClick={() => onOpenDriverProfile(account.handle)}
                    className="inline-flex items-center gap-1 min-h-[44px] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline cursor-pointer"
                  >
                    <UserCircle size={15} weight="duotone" className="text-[var(--accent-text)]" />
                    <span>{fi ? 'Julkinen profiili' : 'Public profile'}</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={onOpenPoints}
                  className="inline-flex items-center min-h-[44px] text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  {fi ? 'Näytä pistehistoria →' : 'View points history →'}
                </button>
              </div>
            </div>

            {/* 3-Column Flat Telemetry Strip */}
            <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] pt-0.5">
              <div className="pr-3">
                <div className="text-[12px] text-[var(--text-muted)]">
                  {fi ? 'Tämä viikko' : 'This week'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
                  #{userRankPos} · {driverStats.weeklyUpdates}
                </div>
              </div>
              <div className="px-3">
                <div className="text-[12px] text-[var(--text-muted)]">
                  {fi ? 'Päivitysputki' : 'Streak'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--accent-text)] mt-0.5 inline-flex items-center gap-1">
                  <Fire size={13} weight="duotone" />
                  <span>
                    {driverStats.streakDays} {fi ? 'pv' : 'd'}
                  </span>
                </div>
              </div>
              <div className="pl-3">
                <div className="text-[12px] text-[var(--text-muted)]">
                  {fi ? 'Luottamus' : 'Trust'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--signal-best)] mt-0.5">
                  {account.trustScore}/100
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
                <div className="text-[12px] text-[var(--text-secondary)] leading-snug">
                  {userStanding.message}
                </div>
              </div>
            )}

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
                    ? 'Kirjaudu sisään ja kerää XP:tä hintapäivityksistä, nouse 10 liigassa ja valloita asemakruunuja.'
                    : 'Sign in to earn XP from price updates, climb all 10 leagues, upload a profile photo, and claim Station Crowns.'}
                </p>
              </div>
              <div className="shrink-0">
                <RankCrest tier="legend" size={44} />
              </div>
            </div>

            <button
              type="button"
              onClick={onSignIn}
              className="w-full h-10 px-4 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors cursor-pointer"
            >
              {fi ? 'Kirjaudu sisään tai luo tili' : 'Sign in or create account'}
            </button>
          </div>
        )}

        {/* Full 10-League Clash-Style Metallic Crest Ladder (2 rows of 5) */}
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
            <span className="font-semibold text-[var(--text-secondary)]">
              {fi ? '10 liigaa (III–I → Bensalegenda)' : '10 Leagues (III–I → Bensa Legend)'}
            </span>
            <span className="font-telemetry">65k XP</span>
          </div>
          <div className="grid grid-cols-3 min-[360px]:grid-cols-4 gap-1">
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
                  title={`${fi ? tier.nameFi : tier.nameEn} · ${tier.minXp.toLocaleString(
                    fi ? 'fi-FI' : 'en-US'
                  )} XP`}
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
                  <span className="text-[12px] font-semibold text-[var(--text-primary)] mt-1 truncate max-w-full">
                    {fi ? tier.nameFi : tier.nameEn === 'Bensa Legend' ? 'Legend' : tier.nameEn}
                  </span>
                  <span className="font-telemetry text-[12px] text-[var(--text-muted)] leading-none mt-0.5">
                    {xpTag}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2: Weekly Tasks from the server (signed-in drivers) */}
      {account && weeklyTasks.length > 0 && (
        <section className="px-4 py-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Scroll size={16} weight="duotone" className="text-[var(--signal-gold)]" />
              <h3 className="text-sm font-bold">
                {fi ? 'Viikon tehtävät' : "This week's tasks"}
              </h3>
            </div>
            <span className="font-telemetry text-[12px] font-semibold text-[var(--text-muted)]">
              {weeklyTasks.filter((task) => task.done).length}/{weeklyTasks.length}
            </span>
          </div>

          <div className="space-y-2">
            {weeklyTasks.map((task) => {
              const pct = Math.min(100, Math.round((task.progress / Math.max(1, task.goal)) * 100));
              return (
                <div
                  key={task.taskKey}
                  className={`p-2.5 rounded-xl border transition-colors ${
                    task.done
                      ? 'bg-[var(--signal-best-faint)] border-[var(--signal-best)]/25'
                      : 'bg-[var(--bg-elevated)]/55 border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)] leading-snug">
                      {describeWeeklyTask(task, lang)}
                    </span>

                    <span
                      className={`font-telemetry text-[12px] font-extrabold shrink-0 ${
                        task.done ? 'text-[var(--signal-best)]' : 'text-[var(--accent-text)]'
                      }`}
                    >
                      {task.done ? (fi ? '✓ Valmis' : '✓ Done') : `+${task.points}`}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-1 text-[12px] text-[var(--text-muted)]">
                    <span>{fi ? 'Edistyminen' : 'Progress'}</span>
                    <span className="font-telemetry font-semibold shrink-0">
                      {task.progress}/{task.goal}
                    </span>
                  </div>

                  <div className="h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden mt-1.5">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        task.done ? 'bg-[var(--signal-best)]' : 'bg-[var(--accent-primary)]'
                      }`}
                      style={{ width: `${Math.max(task.progress > 0 ? 10 : 0, pct)}%` }}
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
          <span className="text-[12px] font-semibold text-[var(--signal-best)]">
            {fi ? '+25 uusi kunta' : '+25 new town'}
          </span>
        </div>

        <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)]">
          <div className="pr-3">
            <div className="text-[12px] text-[var(--text-muted)]">
              {fi ? 'Asemia' : 'Stations'}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
              {driverStats.visitedStationIds.length}
              <span className="text-[12px] font-normal text-[var(--text-muted)]">
                /{allStations.length.toLocaleString(fi ? 'fi-FI' : 'en-US')}
              </span>
            </div>
          </div>
          <div className="px-3">
            <div className="text-[12px] text-[var(--text-muted)]">
              {fi ? 'Kuntia' : 'Towns'}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--signal-best)] mt-0.5">
              {driverStats.visitedCities.length}
              <span className="text-[12px] font-normal text-[var(--text-muted)]">
                /{totalFinlandTowns}
              </span>
            </div>
          </div>
          <div className="pl-3">
            <div className="text-[12px] text-[var(--text-muted)]">
              {fi ? 'Kruunuja' : 'Crowns'}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--signal-gold)] mt-0.5 inline-flex items-center gap-1">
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
                className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-secondary)]"
              >
                {city}
              </span>
            ))}
            {driverStats.visitedCities.length > 10 && (
              <span className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[12px] font-telemetry text-[var(--text-muted)]">
                +{driverStats.visitedCities.length - 10}
              </span>
            )}
          </div>
        )}
      </section>
      )}

      {/* Section 4: Stations nearby that need a new price + Town freshness bar */}
      {pricesLoaded && (
      <section className="px-4 py-4 space-y-2.5">
        {townFreshness && townFreshness.totalStations > 0 && (
          <button
            type="button"
            onClick={() => onOpenTown?.(townFreshness.slug)}
            disabled={!onOpenTown}
            className="w-full p-3 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-left space-y-1.5 transition-colors cursor-pointer disabled:cursor-default"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--text-primary)] truncate">
                {townFreshness.town}: {townFreshness.checkedWithin24h}/{townFreshness.totalStations}{' '}
                {fi ? 'tarkistettu 24 t' : 'checked in 24h'}
              </span>
              <span className="inline-flex items-center gap-1 font-telemetry font-bold text-[var(--accent-text)] shrink-0">
                <span>{townFreshness.percent} %</span>
                {onOpenTown && <CaretRight size={13} />}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-300"
                style={{ width: `${Math.max(townFreshness.checkedWithin24h > 0 ? 5 : 0, townFreshness.percent)}%` }}
              />
            </div>
          </button>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Target size={16} weight="duotone" className="text-[var(--accent-text)]" />
            <h3 className="text-sm font-bold">
              {fi ? 'Palkkioasemat lähellä' : 'Bounty stations nearby'}
            </h3>
          </div>
          <span className="text-[12px] font-semibold text-[var(--accent-text)]">
            {fi ? 'Päivitä & tienaa' : 'Update to earn'}
          </span>
        </div>

        {bounties.length > 0 ? (
          <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 overflow-hidden">
            {bounties.map((item) => {
              const freshness =
                item.hasPrice && item.priceEntry
                  ? getPriceFreshness(item.priceEntry.checkedAt ?? item.priceEntry.updatedAt, lang)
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
                      <div className="inline-flex items-center gap-1 text-[12px] text-[var(--signal-warn)] font-medium">
                        <Clock size={11} weight="bold" />
                        <span>
                          {freshness ? freshness.relative : fi ? 'Ei hintaa vielä' : 'No price yet'} ·{' '}
                          {formatKm(item.distanceKm, lang)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span className="font-telemetry text-[12px] font-extrabold px-2 py-1 rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-text)] border border-[var(--accent-primary)]/30 shrink-0 whitespace-nowrap">
                    {fi ? 'Tarkista' : 'Check'}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div
            className={`flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium ${
              hasStationsNearby
                ? 'bg-[var(--signal-best-bg)] text-[var(--signal-best)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
            }`}
          >
            {hasStationsNearby && <CheckCircle size={15} weight="duotone" />}
            <span>
              {hasStationsNearby
                ? fi
                  ? 'Kaikki lähiasemat on päivitetty tuoreeltaan!'
                  : 'All nearby stations are freshly updated!'
                : fi
                ? `Ei asemia ${BOUNTY_RADIUS_KM} km:n säteellä.`
                : `No stations within ${BOUNTY_RADIUS_KM} km.`}
            </span>
          </div>
        )}
      </section>
      )}

      {/* Section 5: Weekly League Group (<=20), Town Opt-In Board & Country Board */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Trophy size={16} weight="duotone" className="text-[var(--signal-gold)]" />
            <h3 className="text-sm font-bold">
              {fi ? 'Viikkoliiga' : 'Weekly League'}
            </h3>
          </div>
          <span className="font-telemetry text-[12px] text-[var(--text-muted)]">
            {countdown}
          </span>
        </div>

        {/* Last week's promotion / demotion outcome banner */}
        {myLeague?.lastWeekOutcome && myLeague.lastWeekOutcome !== 'stayed' && (
          <div
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              myLeague.lastWeekOutcome === 'promoted'
                ? 'bg-[var(--signal-best-faint)] border-[var(--signal-best)]/30 text-[var(--signal-best)]'
                : 'bg-[var(--signal-warn-bg)] border-[var(--signal-warn-border)] text-[var(--signal-warn)]'
            }`}
          >
            {myLeague.lastWeekOutcome === 'promoted' ? (
              <ArrowUp size={14} weight="bold" className="shrink-0" />
            ) : (
              <ArrowDown size={14} weight="bold" className="shrink-0" />
            )}
            <span>
              {myLeague.lastWeekOutcome === 'promoted'
                ? fi
                  ? 'Nousit ylempään liigaan viime viikolta!'
                  : 'You were promoted from last week’s group!'
                : fi
                ? 'Putosit liigaa alemmas viime viikolta — kerää pisteitä nousuun!'
                : 'You moved down a league last week — earn points to climb back!'}
            </span>
          </div>
        )}

        {/* Board selector: My Group (<=20) | Town | Country */}
        <div
          role="tablist"
          aria-label={fi ? 'Tulostaulukko' : 'Leaderboard view'}
          className="grid grid-cols-3 p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
        >
          {(
            [
              { id: 'group', label: fi ? 'Oma ryhmä' : 'My group', show: Boolean(account && myLeague) },
              { id: 'town', label: currentTown || (fi ? 'Kunta' : 'Town'), show: Boolean(currentTown) },
              { id: 'country', label: fi ? 'Suomi' : 'Finland', show: true },
            ] as const
          ).map((tab) => {
            const active = (boardTab === 'group' && (!account || !myLeague) ? 'country' : boardTab) === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={!tab.show}
                onClick={() => setBoardTab(tab.id)}
                className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold truncate transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]'
                    : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Group view (<=20 drivers in same league, top 30% promote / bottom 30% demote) */}
        {boardTab === 'group' && account && myLeague ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[var(--signal-best-faint)] border-b border-[var(--signal-best)]/20 text-[12px]">
              <span className="font-bold text-[var(--signal-best)] inline-flex items-center gap-1.5">
                <RankCrest tier={myLeague.leagueSlug} size={16} />
                <span>
                  {fi ? leagueTier(myLeague.leagueId).nameFi : leagueTier(myLeague.leagueId).nameEn} ·{' '}
                  {fi ? `Ryhmä ${myLeague.groupNo}` : `Group ${myLeague.groupNo}`}
                </span>
              </span>
              <span className="font-telemetry font-semibold text-[var(--text-secondary)]">
                {myLeague.confirmedOnly
                  ? fi
                    ? `≥ ${myLeague.minWeekXp} vahv. XP`
                    : `≥ ${myLeague.minWeekXp} conf. XP`
                  : fi
                  ? `≥ ${myLeague.minWeekXp} XP nousuun`
                  : `≥ ${myLeague.minWeekXp} XP to rise`}
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {myLeague.members.map((m) => {
                const tier = leagueTier(myLeague.leagueId);
                return (
                  <button
                    key={m.handle}
                    type="button"
                    onClick={() => onOpenDriverProfile?.(m.handle)}
                    disabled={!onOpenDriverProfile}
                    className={`w-full min-h-[52px] flex items-center justify-between gap-2.5 px-3 py-2.5 text-left transition-colors ${
                      onOpenDriverProfile ? 'hover:bg-[var(--bg-subtle)] cursor-pointer' : 'cursor-default'
                    } ${
                      m.isMe
                        ? 'bg-[var(--accent-primary-faint)] border-l-2 border-l-[var(--accent-primary)]'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-telemetry text-xs font-extrabold w-5 text-center shrink-0 ${
                          m.zone === 'promote'
                            ? 'text-[var(--signal-best)]'
                            : m.zone === 'demote'
                            ? 'text-[var(--signal-danger)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        #{m.rank}
                      </span>
                      <DriverAvatar
                        handle={m.handle}
                        avatarDataUrl={m.avatarUrl ?? undefined}
                        tier={tier.id}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {m.handle}
                          </span>
                          {m.isMe && (
                            <span className="text-[12px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent-primary)] text-[var(--on-accent)]">
                              {fi ? 'Sinä' : 'You'}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] inline-flex items-center gap-1">
                          {m.zone === 'promote' ? (
                            <span className="text-[var(--signal-best)] font-semibold">
                              ↑ {fi ? 'Nousualue' : 'Promotion zone'}
                            </span>
                          ) : m.zone === 'demote' ? (
                            <span className="text-[var(--signal-danger)] font-semibold">
                              ↓ {fi ? 'Putoamisraja' : 'Demotion zone'}
                            </span>
                          ) : (
                            <span>{fi ? 'Turvassa' : 'Safe'}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="font-telemetry text-sm font-extrabold text-[var(--text-primary)]">
                          {m.score} XP
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)]">
                          {myLeague.confirmedOnly ? (fi ? 'vahvistettu' : 'confirmed') : fi ? 'tällä vk' : 'this wk'}
                        </div>
                      </div>
                      {onOpenDriverProfile && (
                        <CaretRight size={14} className="text-[var(--text-muted)] shrink-0" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : boardTab === 'town' && currentTown ? (
          <div className="space-y-2.5">
            {account && myLeague && (
              <div className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text-primary)]">
                    {fi ? `Näy kunnan ${currentTown} listalla` : `Appear on ${currentTown} board`}
                  </div>
                  <div className="text-[12px] text-[var(--text-muted)]">
                    {fi
                      ? 'Valinnainen — näyttää vain päivitysmääräsi tässä kunnassa'
                      : 'Opt-in — shows only your check count in this town'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={optInBusy}
                  onClick={() => void handleToggleTownOptIn()}
                  className={`px-3 min-h-[44px] rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                    myLeague.areaBoardOptIn
                      ? 'bg-[var(--signal-best-bg)] text-[var(--signal-best)] border border-[var(--signal-best)]/30'
                      : 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  }`}
                >
                  {myLeague.areaBoardOptIn ? (fi ? 'Mukana ✓' : 'Joined ✓') : fi ? 'Liity' : 'Join'}
                </button>
              </div>
            )}

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden divide-y divide-[var(--border-subtle)]">
              {townBoard.length === 0 ? (
                <div className="px-4 py-6 text-center space-y-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {fi ? `Ei julkisia kuskeja kunnassa ${currentTown}` : `No opted-in drivers in ${currentTown} yet`}
                  </div>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    {fi
                      ? 'Kuntalistalla näkyvät vain siihen liittyneet kuskit.'
                      : 'Only drivers who opt in appear on town leaderboards.'}
                  </p>
                </div>
              ) : (
                townBoard.map((drv, idx) => {
                  const tier = leagueTier(drv.leagueId);
                  return (
                    <button
                      key={drv.handle}
                      type="button"
                      onClick={() => onOpenDriverProfile?.(drv.handle)}
                      className="w-full min-h-[52px] flex items-center justify-between gap-2.5 px-3 py-2.5 text-left hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-telemetry text-xs font-extrabold w-5 text-center text-[var(--text-muted)] shrink-0">
                          #{idx + 1}
                        </span>
                        <DriverAvatar
                          handle={drv.handle}
                          avatarDataUrl={drv.avatarUrl ?? undefined}
                          tier={tier.id}
                          size="sm"
                        />
                        <div className="min-w-0 flex items-center gap-1.5">
                          <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {drv.handle}
                          </span>
                          <RankCrest tier={tier.id} size={16} />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-telemetry text-sm font-extrabold text-[var(--text-primary)]">
                          {drv.score}
                        </span>
                        <CaretRight size={14} className="text-[var(--text-muted)]" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden">
          <div className="flex items-center justify-between px-3 py-1.5 bg-[var(--signal-best-faint)] border-b border-[var(--signal-best)]/20 text-[12px] font-bold text-[var(--signal-best)]">
            <span className="inline-flex items-center gap-1">
              <ArrowUp size={11} weight="bold" />
              <span>{fi ? 'Koko Suomen kärki tällä viikolla' : 'Finland weekly top drivers'}</span>
            </span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {leaderboard.length === 0 ? (
              <div className="px-4 py-6 text-center space-y-1">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {fi ? 'Ei päivityksiä vielä tällä viikolla' : 'No updates yet this week'}
                </div>
                <p className="text-[12px] text-[var(--text-muted)]">
                  {fi
                    ? 'Ilmoita ensimmäinen tolppahinta ja nappaa viikon #1-sija.'
                    : 'Report the first pump sign price to claim #1 on this week’s board.'}
                </p>
              </div>
            ) : (
              leaderboard.slice(0, 8).map((drv, idx) => {
                const rank = idx + 1;
                const tier = leagueTier(drv.league);
                const rankColor =
                  rank === 1
                    ? 'text-[var(--signal-gold)]'
                    : rank === 2
                    ? 'text-[var(--text-secondary)]'
                    : rank === 3
                    ? 'text-[var(--signal-warn)]'
                    : 'text-[var(--text-muted)]';

                return (
                  <React.Fragment key={drv.handle}>
                    <button
                      type="button"
                      onClick={() => onOpenDriverProfile?.(drv.handle)}
                      disabled={!onOpenDriverProfile}
                      className={`w-full min-h-[52px] flex items-center justify-between gap-2.5 px-3 py-2.5 text-left transition-colors ${
                        onOpenDriverProfile
                          ? 'hover:bg-[var(--bg-elevated)] cursor-pointer'
                          : 'cursor-default'
                      } ${
                        drv.isCurrentUser
                          ? 'bg-[var(--accent-primary-faint)] border-l-2 border-l-[var(--accent-primary)]'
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
                          tier={tier.id}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                              {drv.handle}
                            </span>
                            {drv.isCurrentUser && (
                              <span className="text-[12px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent-primary)] text-[var(--on-accent)]">
                                {fi ? 'Sinä' : 'You'}
                              </span>
                            )}
                            <RankCrest tier={tier.id} size={17} />
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)]">
                            {fi ? tier.nameFi : tier.nameEn}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="font-telemetry text-sm font-extrabold text-[var(--text-primary)]">
                            {drv.weeklyUpdates}
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)]">
                            {fi ? 'tällä vk' : 'this wk'}
                          </div>
                        </div>
                        {onOpenDriverProfile && (
                          <CaretRight size={14} className="text-[var(--text-muted)] shrink-0" />
                        )}
                      </div>
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>
        </div>
        )}
      </section>

      {/* Section 6: 4-Star Progressive Badges Trophy Case */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">
            {fi ? 'Tähtisaavutukset (4 tasoa)' : 'Progressive Badges (4 Stars)'}
          </h3>
          <span className="font-telemetry text-xs font-semibold text-[var(--signal-gold)]">
            ★ {totalStarsEarned}/{maxStarsPossible}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {badgeProgressList.map((bp) => (
            <AchievementBadgeTile key={bp.badge.id} progress={bp} lang={lang} />
          ))}
        </div>
      </section>
        </>
      )}
    </div>
  );
};
