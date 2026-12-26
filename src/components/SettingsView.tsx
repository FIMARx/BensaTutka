import React, { useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  Camera,
  Check,
  CrosshairSimple,
  GlobeHemisphereWest,
  MapTrifold,
  Monitor,
  MoonStars,
  PencilSimple,
  ShieldCheck,
  SignOut,
  SunDim,
  Trash,
  Warning,
  X,
} from '@phosphor-icons/react';
import type { DriverAccount, ThemePreference } from '../types/fuel';
import type { Language } from '../i18n/translations';
import type { MapLayerMode } from './FuelMap';
import { getDriverProgress, type DriverStats } from '../engine/gamification';
import { HANDLE_MAX_LENGTH, HANDLE_RULE, isValidHandle } from '../engine/authMessages';
import { useAvatarPicker } from '../hooks/useAvatarPicker';
import { AppleMapsIcon, GoogleMapsIcon, WazeIcon } from './BrandIcons';
import { AuthFormPanel } from './AuthFormPanel';
import { DriverAvatar, RankCrest } from './RankBadges';
import { isAppleDevice } from '../services/externalGeo';
import { buildBugReportUrl } from '../services/bugReport';
import { ToggleSwitch } from './ToggleSwitch';

interface SettingsViewProps {
  account: DriverAccount | null;
  driverStats: DriverStats;
  onUpdateHandle: (handle: string) => Promise<'ok' | 'taken' | 'failed'>;
  onUpdateAvatar: (image: Blob | null) => Promise<void>;
  onSignOut: () => void;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  easyRead: boolean;
  onChangeEasyRead: (v: boolean) => void;
  theme: ThemePreference;
  systemTheme: 'dark' | 'light';
  onChangeTheme: (theme: ThemePreference) => void;
  navApp: 'waze' | 'google';
  onChangeNavApp: (app: 'waze' | 'google') => void;
  mapLayerMode: MapLayerMode;
  onChangeMapLayerMode: (mode: MapLayerMode) => void;
  locationLabel: string;
  locationMode: 'locating' | 'gps' | 'approx' | 'fallback';
  onRequestGps: () => void;
  hideSuspectedTrolls: boolean;
  trollCount: number;
  onChangeHideSuspectedTrolls: (v: boolean) => void;
  stationCount: number;
  liveDbStatus: 'connecting' | 'connected' | 'offline';
  livePriceCount: number;
  isSyncingOsm: boolean;
  onRefreshStations: () => void;
  onResetPreferences: () => void;
}

const SEG_ACTIVE =
  'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]';
const SEG_IDLE =
  'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]';

export const SettingsView: React.FC<SettingsViewProps> = ({
  account,
  driverStats,
  onUpdateHandle,
  onUpdateAvatar,
  onSignOut,
  lang,
  onChangeLang,
  easyRead,
  onChangeEasyRead,
  theme,
  systemTheme,
  onChangeTheme,
  navApp,
  onChangeNavApp,
  mapLayerMode,
  onChangeMapLayerMode,
  locationLabel,
  locationMode,
  onRequestGps,
  hideSuspectedTrolls,
  trollCount,
  onChangeHideSuspectedTrolls,
  stationCount,
  liveDbStatus,
  livePriceCount,
  isSyncingOsm,
  onRefreshStations,
  onResetPreferences,
}) => {
  const fi = lang === 'fi';
  const apple = isAppleDevice();
  const progress = getDriverProgress(driverStats.xp);

  const [editingHandle, setEditingHandle] = useState(false);
  const [handleDraft, setHandleDraft] = useState('');
  const [handleError, setHandleError] = useState<string | null>(null);
  const [savingHandle, setSavingHandle] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const avatar = useAvatarPicker(onUpdateAvatar, lang);

  const handleStartEditHandle = () => {
    if (!account) return;
    setHandleDraft(account.handle);
    setHandleError(null);
    setEditingHandle(true);
  };

  const handleSaveHandle = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = handleDraft.trim();
    if (next === account?.handle) {
      setEditingHandle(false);
      return;
    }
    if (!isValidHandle(next)) {
      setHandleError(HANDLE_RULE[lang]);
      return;
    }
    setSavingHandle(true);
    setHandleError(null);
    const result = await onUpdateHandle(next);
    setSavingHandle(false);
    if (result === 'ok') {
      setEditingHandle(false);
    } else if (result === 'taken') {
      setHandleError(fi ? 'Nimimerkki on jo käytössä. Valitse toinen.' : 'This handle is already taken. Choose another.');
    } else {
      setHandleError(
        fi
          ? 'Nimimerkkiä ei voitu tallentaa. Tarkista yhteytesi ja yritä uudelleen.'
          : 'The handle could not be saved. Check your connection and try again.'
      );
    }
  };

  const systemThemeLabel = fi
    ? systemTheme === 'dark'
      ? 'tumma'
      : 'vaalea'
    : systemTheme;

  const formattedStationCount = stationCount.toLocaleString(fi ? 'fi-FI' : 'en-US');

  const locationStatusText =
    locationMode === 'locating'
      ? fi
        ? 'Paikannetaan...'
        : 'Locating...'
      : locationMode === 'gps'
      ? `GPS · ${locationLabel}`
      : locationMode === 'approx'
      ? `${fi ? 'Arvioitu' : 'Approximate'} · ${locationLabel}`
      : `${fi ? 'Oletus' : 'Default'} · ${locationLabel}`;

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Header + Account / Login Section */}
      <section className="px-4 py-4 space-y-4">
        <div>
          <h2 className="text-[17px] font-bold tracking-tight">
            {fi ? 'Tili ja asetukset' : 'Account & Settings'}
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {fi
              ? 'Synkronoi autotalli, etukortit ja luotettavuuspisteesi.'
              : 'Sync your garage, loyalty cards, and trusted reporter score.'}
          </p>
        </div>

        {account ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={avatar.busy}
                    title={fi ? 'Vaihda profiilikuva' : 'Upload profile photo'}
                    className="relative group rounded-full cursor-pointer block"
                  >
                    <DriverAvatar
                      handle={account.handle}
                      avatarDataUrl={account.avatarDataUrl}
                      tier={progress.tier.id}
                      size="md"
                    />
                    <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--text-primary)] group-hover:bg-[var(--accent-primary)] group-hover:text-[var(--on-accent)] transition-colors">
                      <Camera size={11} weight="bold" />
                    </span>
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void avatar.pick(e)}
                    className="hidden"
                  />
                </div>

                {editingHandle ? (
                  <form onSubmit={(e) => void handleSaveHandle(e)} className="flex items-center gap-1.5 flex-1 min-w-0">
                    <input
                      type="text"
                      value={handleDraft}
                      onChange={(e) => setHandleDraft(e.target.value)}
                      maxLength={HANDLE_MAX_LENGTH}
                      disabled={savingHandle}
                      autoFocus
                      aria-label={fi ? 'Muokkaa nimimerkkiä' : 'Edit driver handle'}
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--accent-primary)] text-xs font-semibold focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingHandle}
                      aria-label={fi ? 'Tallenna nimimerkki' : 'Save handle'}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Check size={14} weight="bold" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingHandle(false)}
                      aria-label={fi ? 'Peruuta' : 'Cancel'}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer shrink-0"
                    >
                      <X size={14} weight="bold" />
                    </button>
                  </form>
                ) : (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                        {account.handle}
                      </span>
                      <button
                        type="button"
                        onClick={handleStartEditHandle}
                        aria-label={fi ? 'Muokkaa nimimerkkiä' : 'Edit handle'}
                        title={fi ? 'Muokkaa nimimerkkiä' : 'Edit handle'}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
                      >
                        <PencilSimple size={13} weight="bold" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                      <span className="truncate">{account.email}</span>
                      {account.emailVerified && (
                        <span
                          title={fi ? 'Vahvistettu sähköposti' : 'Verified email'}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--signal-best-bg)] text-[12px] font-bold text-[var(--signal-best)] shrink-0"
                        >
                          <ShieldCheck size={11} weight="duotone" />
                          <span>{fi ? 'Vahvistettu' : 'Verified'}</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {!editingHandle && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer shrink-0"
                >
                  <SignOut size={15} />
                  <span>{fi ? 'Ulos' : 'Sign out'}</span>
                </button>
              )}
            </div>

            {[editingHandle && handleError, avatar.error].filter(Boolean).map((problem) => (
              <p
                key={String(problem)}
                role="alert"
                className="text-[12px] text-[var(--signal-danger)] leading-snug"
              >
                {problem}
              </p>
            ))}

            <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <RankCrest tier={progress.tier.id} size={22} />
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text-primary)] truncate">
                    LVL {progress.level} · {fi ? progress.fullTierLabelFi : progress.fullTierLabelEn}
                  </div>
                  <div className="text-[12px] font-telemetry text-[var(--text-muted)]">
                    {progress.xp.toLocaleString(fi ? 'fi-FI' : 'en-US')} XP ·{' '}
                    {fi ? 'luottamus' : 'trust'} {account.trustScore}/100
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--signal-best)] shrink-0">
                <ShieldCheck size={14} weight="duotone" />
                <span>
                  {driverStats.reportsCount} {fi ? 'päiv.' : driverStats.reportsCount === 1 ? 'report' : 'reports'}
                </span>
              </span>
            </div>

            {account.emailVerified === false && (
              <AuthFormPanel lang={lang} initialMode="verify_sent" verifyEmail={account.email} />
            )}

            {account.avatarDataUrl && (
              <button
                type="button"
                onClick={() => void onUpdateAvatar(null)}
                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--signal-danger)] cursor-pointer"
              >
                <Trash size={12} />
                <span>{fi ? 'Poista profiilikuva' : 'Remove profile photo'}</span>
              </button>
            )}
          </div>
        ) : (
          <AuthFormPanel lang={lang} />
        )}
      </section>

      {/* Display, Language & Readability */}
      <section className="px-4 py-4 space-y-4">
        <h3 className="text-xs font-bold text-[var(--text-secondary)]">
          {fi ? 'Kieli ja näkymä' : 'Language & Display'}
        </h3>

        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[var(--text-primary)]">
            {fi ? 'Sovelluksen kieli' : 'App language'}
          </div>
          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            {(
              [
                { code: 'fi', label: 'Suomi' },
                { code: 'en', label: 'English' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => onChangeLang(opt.code)}
                aria-pressed={lang === opt.code}
                className={`h-9 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  lang === opt.code ? SEG_ACTIVE : SEG_IDLE
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              {fi ? 'Iso teksti (helppolukuinen)' : 'Large text (Easy Read)'}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)]">
              {fi
                ? 'Suurentaa hinnat ja piilottaa ylimääräisen teknisemmän datan'
                : 'Enlarges prices and hides extra technical sub-lines'}
            </div>
          </div>
          <ToggleSwitch checked={easyRead} onChange={onChangeEasyRead} />
        </label>

        <fieldset className="border-0 p-0 m-0 space-y-1.5">
          <legend className="text-xs font-medium text-[var(--text-primary)]">
            {fi ? 'Teema' : 'Theme'}
          </legend>
          <div className="grid grid-cols-3 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            {(
              [
                { id: 'system', label: `Auto (${systemThemeLabel})`, Icon: Monitor },
                { id: 'dark', label: fi ? 'Tumma' : 'Dark', Icon: MoonStars },
                { id: 'light', label: fi ? 'Vaalea' : 'Light', Icon: SunDim },
              ] as const
            ).map(({ id, label, Icon }) => (
              <label
                key={id}
                className={`flex items-center justify-center gap-1.5 h-9 px-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  theme === id ? SEG_ACTIVE : SEG_IDLE
                }`}
              >
                <input
                  type="radio"
                  name="settingsTheme"
                  value={id}
                  checked={theme === id}
                  onChange={() => onChangeTheme(id)}
                  className="visually-hidden"
                />
                <Icon size={15} weight={theme === id ? 'duotone' : 'regular'} className="shrink-0" />
                <span className="truncate">{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      {/* Navigation, Location & Map Defaults */}
      <section className="px-4 py-4 space-y-4">
        <h3 className="text-xs font-bold text-[var(--text-secondary)]">
          {fi ? 'Sijainti, navigointi ja kartta' : 'Location, Navigation & Map'}
        </h3>

        {/* Live GPS Status & Refresh Row */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[var(--text-primary)]">
              {fi ? 'Oma sijainti' : 'Current location'}
            </div>
            <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] mt-0.5">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  locationMode === 'gps'
                    ? 'bg-[var(--signal-best)]'
                    : locationMode === 'locating'
                    ? 'bg-[var(--accent-primary)] animate-pulse'
                    : 'bg-[var(--text-muted)]'
                }`}
              />
              <span className="truncate">{locationStatusText}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onRequestGps}
            className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer shrink-0"
          >
            <CrosshairSimple size={14} weight="bold" />
            <span>{fi ? 'Paikanna' : 'Update GPS'}</span>
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[var(--text-primary)]">
            {fi ? 'Oletusnavigaattori' : 'Default navigation app'}
          </div>
          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => onChangeNavApp('waze')}
              aria-pressed={navApp === 'waze'}
              className={`inline-flex items-center justify-center gap-1.5 h-9 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                navApp === 'waze' ? SEG_ACTIVE : SEG_IDLE
              }`}
            >
              <WazeIcon className="w-3.5 h-3.5" />
              <span>Waze</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeNavApp('google')}
              aria-pressed={navApp === 'google'}
              className={`inline-flex items-center justify-center gap-1.5 h-9 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                navApp === 'google' ? SEG_ACTIVE : SEG_IDLE
              }`}
            >
              {apple ? (
                <AppleMapsIcon className="w-3.5 h-3.5" />
              ) : (
                <GoogleMapsIcon className="w-3.5 h-3.5" />
              )}
              <span>{apple ? 'Apple Maps' : 'Google Maps'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[var(--text-primary)]">
            {fi ? 'Karttatyyli' : 'Map imagery'}
          </div>
          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => onChangeMapLayerMode('standard')}
              aria-pressed={mapLayerMode === 'standard'}
              className={`inline-flex items-center justify-center gap-1.5 h-9 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                mapLayerMode === 'standard' ? SEG_ACTIVE : SEG_IDLE
              }`}
            >
              <MapTrifold size={15} weight={mapLayerMode === 'standard' ? 'duotone' : 'regular'} />
              <span>{fi ? 'Vektorikartta' : 'Vector map'}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMapLayerMode('satellite')}
              aria-pressed={mapLayerMode === 'satellite'}
              className={`inline-flex items-center justify-center gap-1.5 h-9 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                mapLayerMode === 'satellite' ? SEG_ACTIVE : SEG_IDLE
              }`}
            >
              <GlobeHemisphereWest
                size={15}
                weight={mapLayerMode === 'satellite' ? 'duotone' : 'regular'}
              />
              <span>{fi ? 'Satelliitti' : 'Satellite'}</span>
            </button>
          </div>
        </div>

        {/* Global Anti-Troll Protection Toggle */}
        <label className="flex items-center justify-between gap-3 cursor-pointer pt-0.5">
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              {fi ? 'Piilota epäilyttävät hinnat' : 'Hide suspicious prices'}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)]">
              {trollCount > 0
                ? fi
                  ? `${trollCount} ${trollCount === 1 ? 'epäilyttävä hinta' : 'epäilyttävää hintaa'} juuri nyt`
                  : `${trollCount} suspicious ${trollCount === 1 ? 'price' : 'prices'} right now`
                : fi
                ? 'Näyttää viivan epäilyttävän hinnan tilalla kartalla ja listassa'
                : 'Shows a dash instead of a suspicious price on the map and in the list'}
            </div>
          </div>
          <ToggleSwitch checked={hideSuspectedTrolls} onChange={onChangeHideSuspectedTrolls} />
        </label>
      </section>

      {/* Station Database, Safe Reset & About Footer */}
      <section className="px-4 py-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              {fi ? 'Suomen asematietokanta' : 'Finland station database'}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)] font-telemetry">
              {formattedStationCount}{' '}
              {fi ? 'Neste, ABC, St1 & SEO -asemaa' : 'Neste, ABC, St1 & SEO stations'}
            </div>
            <div className="flex items-center gap-1.5 text-[12px] mt-1">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  liveDbStatus === 'connected'
                    ? 'bg-[var(--signal-best)]'
                    : liveDbStatus === 'connecting'
                    ? 'bg-[var(--accent-primary)] animate-pulse'
                    : 'bg-[var(--text-muted)]'
                }`}
              />
              <span className="text-[var(--text-muted)]">
                {liveDbStatus === 'connected'
                  ? fi
                    ? `Yhteys hintatietokantaan · ${livePriceCount.toLocaleString('fi-FI')} ${
                        livePriceCount === 1 ? 'hinta' : 'hintaa'
                      }`
                    : `Connected to live prices · ${livePriceCount.toLocaleString('en-US')} ${
                        livePriceCount === 1 ? 'price' : 'prices'
                      }`
                  : liveDbStatus === 'connecting'
                  ? fi
                    ? 'Yhdistetään hintatietokantaan...'
                    : 'Connecting to live prices...'
                  : fi
                  ? 'Ei yhteyttä hintatietokantaan'
                  : 'No connection to live prices'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefreshStations}
            disabled={isSyncingOsm}
            className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer disabled:opacity-50 shrink-0"
          >
            <ArrowsClockwise size={14} className={isSyncingOsm ? 'animate-spin' : ''} />
            <span>
              {isSyncingOsm
                ? fi
                  ? 'Päivitetään...'
                  : 'Checking...'
                : fi
                ? 'Päivitä'
                : 'Refresh'}
            </span>
          </button>
        </div>

        {/* 2-Tap Safe Reset Confirmation */}
        {confirmingReset ? (
          <div className="p-3 rounded-lg bg-[var(--signal-danger-faint)] border border-[var(--signal-danger)]/30 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
              <Warning
                size={15}
                weight="duotone"
                className="text-[var(--signal-danger)] shrink-0 mt-0.5"
              />
              <span>
                {fi
                  ? `Nollaa autosi, etukorttisi, suosikkiasemasi, hälytyksesi ja näkymäasetuksesi${
                      account ? ' — myös tililtäsi' : ''
                    }. Tankkausmerkinnät säilyvät.`
                  : `Resets your cars, loyalty cards, favorite stations, alerts, and display preferences${
                      account ? ' — also on your account' : ''
                    }. Your fill-up log is kept.`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmingReset(false);
                  onResetPreferences();
                }}
                className="flex-1 h-8 rounded-lg text-xs font-bold bg-[var(--signal-danger)] text-[var(--on-accent)] hover:brightness-110 transition cursor-pointer"
              >
                {fi ? 'Vahvista palautus' : 'Confirm reset'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="px-3 h-8 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {fi ? 'Peruuta' : 'Cancel'}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingReset(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--signal-danger)] transition-colors cursor-pointer"
          >
            <ArrowCounterClockwise size={14} weight="bold" />
            <span>{fi ? 'Palauta oletusasetukset' : 'Reset preferences'}</span>
          </button>
        )}

        {/* Quiet Native Footer */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-[12px] text-[var(--text-muted)]">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span>
              BensaTutka ·{' '}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[var(--text-secondary)] hover:underline"
              >
                © OpenStreetMap
              </a>{' '}
              ·{' '}
              <a
                href="https://openfreemap.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[var(--text-secondary)] hover:underline"
              >
                OpenFreeMap
              </a>{' '}
              · OpenMapTiles
            </span>
            <a
              href={buildBugReportUrl({
                lang,
                theme: `${theme} (system: ${systemTheme})`,
                locationMode,
                stationCount,
                signedIn: Boolean(account),
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:underline transition-colors"
            >
              {fi ? 'Ilmoita bugi / palaute' : 'Report a bug · GitHub'}
            </a>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span>
              {fi ? 'Versio' : 'Build'} {__APP_COMMIT__}
            </span>
            <a
              href="https://github.com/FIMARx/BensaTutka/discussions"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center font-medium text-[var(--text-muted)] hover:text-[var(--accent-text)] hover:underline transition-colors"
            >
              {fi ? 'Ideat ja keskustelu' : 'Ideas & discussion'}
            </a>
          </div>
          <div>
            {fi
              ? 'Teboil-asemat piilotettu toiminnan ollessa keskeytettynä Suomessa.'
              : 'Teboil stations are hidden while operations in Finland remain suspended.'}
          </div>
        </div>
      </section>
    </div>
  );
};
