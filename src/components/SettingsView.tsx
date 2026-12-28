import React, { useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  Bell,
  Camera,
  CaretRight,
  CarProfile,
  Check,
  CrosshairSimple,
  DeviceMobile,
  DownloadSimple,
  Eye,
  EyeSlash,
  GlobeHemisphereWest,
  Key,
  MapTrifold,
  Monitor,
  MoonStars,
  PencilSimple,
  SealPercent,
  ShieldCheck,
  SignOut,
  SunDim,
  Trash,
  UserCircle,
  Warning,
  X,
} from '@phosphor-icons/react';
import type { ActiveTab, AlertSettings, DriverAccount, ThemePreference } from '../types/fuel';
import type { Language } from '../i18n/translations';
import type { MapLayerMode } from './FuelMap';
import { getDriverProgress, type DriverStats } from '../engine/gamification';
import { describeAuthError, HANDLE_MAX_LENGTH, HANDLE_RULE, isValidHandle } from '../engine/authMessages';
import { updateUserPassword } from '../services/bensatutkaDb';
import { useAvatarPicker } from '../hooks/useAvatarPicker';
import { useInstall } from '../hooks/useInstall';
import { AppleMapsIcon, GoogleMapsIcon, WazeIcon } from './BrandIcons';
import { AuthFormPanel } from './AuthFormPanel';
import { DriverAvatar, RankCrest } from './RankBadges';
import { isAppleDevice } from '../services/externalGeo';
import { buildBugReportUrl } from '../services/bugReport';
import { deleteMyAccount, exportMyDriverData } from '../services/driverProfileDb';
import {
  applyAppearance,
  readStoredAppearance,
  saveAppearance,
  type AppearancePrefs,
} from '../engine/appearance';
import { AppearanceCustomizer } from './AppearanceCustomizer';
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
  locationError?: string | null;
  onRequestGps: () => void;
  hideSuspectedTrolls: boolean;
  trollCount: number;
  onChangeHideSuspectedTrolls: (v: boolean) => void;
  showExtraFuels?: boolean;
  onChangeShowExtraFuels?: (v: boolean) => void;
  stationCount: number;
  liveDbStatus: 'connecting' | 'connected' | 'offline';
  livePriceCount: number;
  pendingCheckCount?: number;
  activeCarLabel?: string;
  activeCardCount?: number;
  favoriteCount?: number;
  alertSettings?: AlertSettings;
  onOpenTab?: (tab: ActiveTab) => void;
  onOpenDriverProfile?: (handle: string) => void;
  onNotify?: (fi: string, en: string) => void;
  isSyncingOsm: boolean;
  onRefreshStations: () => void;
  onResetPreferences: () => void;
}

const SEG_ACTIVE =
  'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]';
const SEG_IDLE =
  'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]';

function readBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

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
  locationError,
  onRequestGps,
  hideSuspectedTrolls,
  trollCount,
  onChangeHideSuspectedTrolls,
  showExtraFuels = false,
  onChangeShowExtraFuels,
  stationCount,
  liveDbStatus,
  livePriceCount,
  pendingCheckCount = 0,
  activeCarLabel,
  activeCardCount = 0,
  favoriteCount = 0,
  alertSettings,
  onOpenTab,
  onOpenDriverProfile,
  onNotify,
  isSyncingOsm,
  onRefreshStations,
  onResetPreferences,
}) => {
  const fi = lang === 'fi';
  const apple = isAppleDevice();
  const progress = getDriverProgress(driverStats.xp);
  const { kind: installKind, install: promptInstall } = useInstall();

  const [editingHandle, setEditingHandle] = useState(false);
  const [handleDraft, setHandleDraft] = useState('');
  const [handleError, setHandleError] = useState<string | null>(null);
  const [savingHandle, setSavingHandle] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [appearance, setAppearance] = useState<AppearancePrefs>(() => readStoredAppearance());
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const avatar = useAvatarPicker(onUpdateAvatar, lang);

  const resolvedMode: 'dark' | 'light' = theme === 'system' ? systemTheme : theme;
  const handleChangeAppearance = (next: AppearancePrefs) => {
    setAppearance(next);
    saveAppearance(next);
    applyAppearance(next, resolvedMode);
  };

  const handleDeleteMyAccount = async () => {
    if (!account || deletingAccount) return;
    setDeletingAccount(true);
    try {
      const result = await deleteMyAccount();
      if (!result.ok) {
        onNotify?.(
          'Tilin poistaminen epäonnistui. Yritä hetken kuluttua uudelleen.',
          'Could not delete your account right now. Please try again.'
        );
        return;
      }
      setConfirmingDelete(false);
      onSignOut();
      onNotify?.('Tilisi ja kaikki henkilötietosi on poistettu.', 'Your account and personal data have been deleted.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleDownloadMyData = async () => {
    if (!account || exportingData) return;
    setExportingData(true);
    try {
      const result = await exportMyDriverData();
      if (!result.ok || !result.payload) {
        onNotify?.(
          'Tietojen lataus epäonnistui. Yritä hetken kuluttua uudelleen.',
          'Could not export your data right now. Please try again.'
        );
        return;
      }
      const json = JSON.stringify(result.payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `bensatutka-${account.handle.toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'driver'}-data.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify?.('Tiedot ladattu JSON-tiedostona.', 'Your data was downloaded as JSON.');
    } finally {
      setExportingData(false);
    }
  };

  const handleStartEditHandle = () => {
    if (!account) return;
    setHandleDraft(account.handle);
    setHandleError(null);
    setEditingHandle(true);
  };

  const handleClosePasswordForm = () => {
    setChangingPassword(false);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setPasswordError(null);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account || savingPassword) return;
    if (newPassword.length < 8) {
      setPasswordError(
        fi
          ? 'Salasana on liian lyhyt. Käytä vähintään 8 merkkiä.'
          : 'The password is too short. Use at least 8 characters.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(fi ? 'Salasanat eivät täsmää.' : 'Passwords do not match.');
      return;
    }
    setSavingPassword(true);
    setPasswordError(null);
    try {
      const result = await updateUserPassword(newPassword);
      if (!result.ok) {
        setPasswordError(describeAuthError(result.error, lang));
        return;
      }
      handleClosePasswordForm();
      onNotify?.('Salasana vaihdettu!', 'Password updated!');
    } finally {
      setSavingPassword(false);
    }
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
      setHandleError(
        fi ? 'Nimimerkki on jo käytössä. Valitse toinen.' : 'This handle is already taken. Choose another.'
      );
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

  const activeAlertRules = alertSettings
    ? [
        alertSettings.hikeContagionEnabled,
        alertSettings.targetPriceEnabled,
        alertSettings.localLowAlertEnabled,
      ].filter(Boolean).length
    : 0;
  const browserPerm = readBrowserNotificationPermission();
  const browserNotifies = Boolean(
    alertSettings?.browserNotificationsEnabled && browserPerm === 'granted'
  );

  const alertsSummaryText = (() => {
    if (!alertSettings) return fi ? 'Hallitse hintatutkassa' : 'Manage in Price Radar';
    if (activeAlertRules === 0) {
      return fi ? 'Pois päältä · määritä tutkan hälytykset' : 'Off · configure alerts in Radar';
    }
    const rulesPart = fi
      ? `${activeAlertRules} ${activeAlertRules === 1 ? 'hälytys' : 'hälytystä'} päällä`
      : `${activeAlertRules} ${activeAlertRules === 1 ? 'alert' : 'alerts'} on`;
    const pushPart = browserNotifies
      ? fi
        ? 'selainilmoitukset käytössä'
        : 'push on'
      : browserPerm === 'denied'
      ? fi
        ? 'selain estää ilmoitukset'
        : 'blocked in browser'
      : fi
      ? 'vain sovelluksessa'
      : 'in-app only';
    return `${rulesPart} · ${pushPart}`;
  })();

  const cardsLabel =
    activeCardCount > 0
      ? fi
        ? `${activeCardCount} ${activeCardCount === 1 ? 'etukortti' : 'etukorttia'}`
        : `${activeCardCount} ${activeCardCount === 1 ? 'card' : 'cards'}`
      : fi
      ? 'Lisää etukortit'
      : 'Add loyalty cards';

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Header + Account / Login Section */}
      <section className="px-4 py-4 space-y-3.5">
        <div>
          <h2 className="text-[17px] font-bold tracking-tight">
            {fi ? 'Tili ja asetukset' : 'Account & Settings'}
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {account
              ? fi
                ? favoriteCount > 0
                  ? `Autotalli, etukortit ja ${favoriteCount} suosikkiasemaa synkronoidaan tilillesi.`
                  : 'Autotalli, etukortit ja luotettavuuspisteesi synkronoidaan tilillesi.'
                : favoriteCount > 0
                ? `Your garage, loyalty cards, and ${favoriteCount} saved ${
                    favoriteCount === 1 ? 'station' : 'stations'
                  } stay synced.`
                : 'Your garage, loyalty cards, and trusted reporter score stay synced.'
              : fi
              ? 'Synkronoi autotalli, etukortit ja luotettavuuspisteesi.'
              : 'Sync your garage, loyalty cards, and trusted reporter score.'}
          </p>
        </div>

        {account ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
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
                  <form
                    onSubmit={(e) => void handleSaveHandle(e)}
                    className="flex items-center gap-1.5 flex-1 min-w-0"
                  >
                    <input
                      type="text"
                      value={handleDraft}
                      onChange={(e) => setHandleDraft(e.target.value)}
                      maxLength={HANDLE_MAX_LENGTH}
                      disabled={savingHandle}
                      autoFocus
                      aria-label={fi ? 'Muokkaa nimimerkkiä' : 'Edit driver handle'}
                      className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--accent-primary)] text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45"
                    />
                    <button
                      type="submit"
                      disabled={savingHandle}
                      aria-label={fi ? 'Tallenna nimimerkki' : 'Save handle'}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Check size={15} weight="bold" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingHandle(false)}
                      aria-label={fi ? 'Peruuta' : 'Cancel'}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer shrink-0"
                    >
                      <X size={15} weight="bold" />
                    </button>
                  </form>
                ) : (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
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
                      {account.avatarDataUrl && (
                        <button
                          type="button"
                          onClick={() => void onUpdateAvatar(null)}
                          aria-label={fi ? 'Poista profiilikuva' : 'Remove profile photo'}
                          title={fi ? 'Poista profiilikuva' : 'Remove profile photo'}
                          className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--signal-danger)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
                        >
                          <Trash size={13} />
                        </button>
                      )}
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

            {/* Tappable Rank & Points History Card */}
            <button
              type="button"
              onClick={() => onOpenTab?.('points')}
              disabled={!onOpenTab}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs gap-2 text-left transition-colors cursor-pointer disabled:cursor-default"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <RankCrest tier={progress.tier.id} size={24} />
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
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--signal-best)]">
                  <ShieldCheck size={14} weight="duotone" />
                  <span>
                    {driverStats.reportsCount}{' '}
                    {fi ? 'päiv.' : driverStats.reportsCount === 1 ? 'report' : 'reports'}
                  </span>
                </span>
                {onOpenTab && <CaretRight size={14} className="text-[var(--text-muted)]" />}
              </div>
            </button>

            {onOpenDriverProfile && (
              <button
                type="button"
                onClick={() => onOpenDriverProfile(account.handle)}
                className="w-full flex items-center justify-between gap-2 px-3 min-h-[44px] rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs text-left transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)] shrink-0">
                  <UserCircle size={16} weight="duotone" className="text-[var(--accent-text)]" />
                  <span>{fi ? 'Julkinen kuskiprofiili' : 'Public driver profile'}</span>
                </span>
                <span className="inline-flex items-center gap-1 min-w-0 text-[12px] text-[var(--text-muted)]">
                  <span className="truncate max-w-[165px]" data-may-cut>/kuski/{account.handle}</span>
                  <CaretRight size={13} className="shrink-0" />
                </span>
              </button>
            )}

            {/* Inline Change Password for signed-in drivers */}
            {changingPassword ? (
              <form
                onSubmit={(e) => void handleSavePassword(e)}
                className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                    <Key size={15} weight="duotone" className="text-[var(--accent-text)]" />
                    <span>{fi ? 'Vaihda salasana' : 'Change password'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleClosePasswordForm}
                    aria-label={fi ? 'Peruuta' : 'Cancel'}
                    className="w-9 h-9 -my-1.5 -mr-1.5 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X size={15} weight="bold" />
                  </button>
                </div>

                <div className="space-y-1">
                  <label htmlFor="settings-new-pw" className="block text-xs font-medium text-[var(--text-secondary)]">
                    {fi ? 'Uusi salasana (väh. 8 merkkiä)' : 'New password (min. 8 characters)'}
                  </label>
                  <div className="relative">
                    <input
                      id="settings-new-pw"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setPasswordError(null);
                      }}
                      className="w-full pl-3 pr-11 h-11 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={
                        showNewPassword
                          ? fi
                            ? 'Piilota salasana'
                            : 'Hide password'
                          : fi
                          ? 'Näytä salasana'
                          : 'Show password'
                      }
                      className="absolute right-0 top-0 w-11 h-11 inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {showNewPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="settings-confirm-pw" className="block text-xs font-medium text-[var(--text-secondary)]">
                    {fi ? 'Vahvista uusi salasana' : 'Confirm new password'}
                  </label>
                  <input
                    id="settings-confirm-pw"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setPasswordError(null);
                    }}
                    className="w-full px-3 h-11 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base text-[var(--text-primary)]"
                  />
                </div>

                {passwordError && (
                  <p role="alert" className="text-xs font-medium text-[var(--signal-danger)] leading-snug">
                    {passwordError}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="flex-1 min-h-[44px] px-3 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check size={14} weight="bold" />
                    <span>
                      {savingPassword
                        ? fi
                          ? 'Tallennetaan…'
                          : 'Saving…'
                        : fi
                        ? 'Tallenna salasana'
                        : 'Save password'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClosePasswordForm}
                    className="min-h-[44px] px-3 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    {fi ? 'Peruuta' : 'Cancel'}
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setChangingPassword(true);
                  setPasswordError(null);
                }}
                className="w-full flex items-center justify-between gap-2 px-3 min-h-[44px] rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs text-left transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                  <Key size={16} weight="duotone" className="text-[var(--accent-text)]" />
                  <span>{fi ? 'Vaihda salasana' : 'Change password'}</span>
                </span>
                <CaretRight size={13} className="text-[var(--text-muted)] shrink-0" />
              </button>
            )}

            {account.emailVerified === false && (
              <AuthFormPanel lang={lang} initialMode="verify_sent" verifyEmail={account.email} />
            )}
          </div>
        ) : (
          <AuthFormPanel lang={lang} />
        )}

        {/* Quick Synced Setup Shortcuts (Active Car & Loyalty Cards) */}
        {onOpenTab && activeCarLabel && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onOpenTab('garage')}
              className="flex items-center justify-between gap-2 px-3 min-h-[44px] rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-left transition-colors cursor-pointer min-w-0"
            >
              <span className="flex items-center gap-2 min-w-0">
                <CarProfile size={16} className="text-[var(--accent-text)] shrink-0" />
                <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {activeCarLabel}
                </span>
              </span>
              <CaretRight size={13} className="text-[var(--text-muted)] shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('discounts')}
              className="flex items-center justify-between gap-2 px-3 min-h-[44px] rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-left transition-colors cursor-pointer min-w-0"
            >
              <span className="flex items-center gap-2 min-w-0">
                <SealPercent
                  size={16}
                  className={
                    activeCardCount > 0
                      ? 'text-[var(--signal-best)] shrink-0'
                      : 'text-[var(--text-muted)] shrink-0'
                  }
                />
                <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {cardsLabel}
                </span>
              </span>
              <CaretRight size={13} className="text-[var(--text-muted)] shrink-0" />
            </button>
          </div>
        )}

        {/* Smart Install App Card (shown only when installable and not yet installed) */}
        {installKind === 'button' && (
          <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--accent-primary)]/30">
            <div className="flex items-center gap-2.5 min-w-0">
              <DeviceMobile size={18} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {fi ? 'Asenna BensaTutka' : 'Install BensaTutka'}
                </div>
                <div className="text-[12px] text-[var(--text-secondary)] truncate">
                  {fi ? 'Nopea käynnistys aloitusnäytöltä' : 'Instant launch from your home screen'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="px-3 h-8 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer shrink-0"
            >
              {fi ? 'Asenna' : 'Install'}
            </button>
          </div>
        )}
        {installKind === 'iphone' && (
          <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <DeviceMobile
              size={18}
              weight="duotone"
              className="text-[var(--accent-text)] shrink-0 mt-0.5"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {fi ? 'Lisää aloitusnäytölle' : 'Add to Home Screen'}
              </div>
              <div className="text-[12px] text-[var(--text-secondary)]">
                {fi
                  ? 'Napauta selaimen Jaa-painiketta ja valitse Lisää Koti-valikkoon.'
                  : 'Tap Share in Safari, then choose Add to Home Screen.'}
              </div>
            </div>
          </div>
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
                ? 'Suurentaa hinnat ja karsii ylimääräiset lisätiedot'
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
                className={`relative flex items-center justify-center gap-1.5 h-9 px-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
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

        <AppearanceCustomizer
          value={appearance}
          onChange={handleChangeAppearance}
          lang={lang}
        />
      </section>

      {/* Navigation, Location, Alerts & Map Defaults */}
      <section className="px-4 py-4 space-y-4">
        <h3 className="text-xs font-bold text-[var(--text-secondary)]">
          {fi ? 'Sijainti, navigointi ja kartta' : 'Location, Navigation & Map'}
        </h3>

        {/* Live GPS Status & Refresh Row */}
        <div className="flex items-start justify-between gap-2.5">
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
            {locationError && locationMode !== 'gps' ? (
              <div className="text-[12px] text-[var(--signal-warn)] mt-0.5 leading-snug break-words">
                {fi ? 'Selaimen vastaus: ' : 'Browser response: '}
                {locationError}
              </div>
            ) : (
              (locationMode === 'approx' || locationMode === 'fallback') && (
                <div className="text-[12px] text-[var(--text-muted)] mt-0.5 leading-snug">
                  {fi
                    ? 'Tarkka GPS laskee kiertotien kulutuksen tarkemmin.'
                    : 'Exact GPS makes detour fuel savings accurate.'}
                </div>
              )
            )}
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

        {/* Smart Price Alerts & Notifications Shortcut */}
        {onOpenTab && (
          <button
            type="button"
            onClick={() => onOpenTab('radar')}
            className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell
                size={16}
                weight={activeAlertRules > 0 ? 'duotone' : 'regular'}
                className={
                  activeAlertRules > 0
                    ? 'text-[var(--accent-text)] shrink-0'
                    : 'text-[var(--text-muted)] shrink-0'
                }
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {fi ? 'Hintahälytykset ja ilmoitukset' : 'Price alerts & notifications'}
                </div>
                <div className="text-[12px] text-[var(--text-secondary)] truncate">
                  {alertsSummaryText}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--accent-text)] shrink-0">
              <span>{fi ? 'Tutka' : 'Radar'}</span>
              <CaretRight size={13} />
            </span>
          </button>
        )}

        {onChangeShowExtraFuels && (
          <div className="flex items-center justify-between gap-3 py-1">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[var(--text-primary)]">
                {fi ? 'EV-lataus, HVO, biokaasu ja polttoöljy' : 'EV charging, HVO, biogas & fuel oil'}
              </div>
              <div className="text-[12px] text-[var(--text-secondary)] leading-snug">
                {fi
                  ? 'Näytä EV-lataus (€/kWh), Neste MY / HVO, CNG-biokaasu ja polttoöljy yläpalkissa ja kartalla'
                  : 'Show EV charging (€/kWh), HVO biodiesel, CNG biogas, and fuel oil in the top bar and map'}
              </div>
            </div>
            <ToggleSwitch
              checked={showExtraFuels}
              onChange={onChangeShowExtraFuels}
              ariaLabel={fi ? 'Näytä EV-lataus, HVO, biokaasu ja polttoöljy' : 'Show EV charging, HVO, biogas and fuel oil'}
            />
          </div>
        )}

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
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              {fi ? 'Suomen asematietokanta' : 'Finland station database'}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)] font-telemetry">
              {formattedStationCount}{' '}
              {fi ? 'Neste-, ABC-, St1- ja SEO-asemaa' : 'Neste, ABC, St1 & SEO stations'}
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
            {pendingCheckCount > 0 && (
              <div className="inline-flex items-center gap-1.5 mt-1.5 px-2 py-0.5 rounded bg-[var(--accent-primary)]/12 text-[12px] font-semibold text-[var(--accent-text)]">
                <span>
                  {fi
                    ? `${pendingCheckCount} ${
                        pendingCheckCount === 1 ? 'hintapäivitys' : 'hintapäivitystä'
                      } odottaa yhteyttä`
                    : `${pendingCheckCount} ${
                        pendingCheckCount === 1 ? 'price check' : 'price checks'
                      } waiting to sync`}
                </span>
              </div>
            )}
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
                {fi ? 'Palauta asetukset' : 'Confirm reset'}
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
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {account && (
              <button
                type="button"
                onClick={() => void handleDownloadMyData()}
                disabled={exportingData}
                className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer disabled:opacity-50"
              >
                <DownloadSimple size={14} weight="bold" />
                <span>
                  {exportingData
                    ? fi
                      ? 'Valmistellaan...'
                      : 'Preparing...'
                    : fi
                    ? 'Lataa tietosi (JSON)'
                    : 'Download my data (JSON)'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--signal-danger)] transition-colors cursor-pointer"
            >
              <ArrowCounterClockwise size={14} weight="bold" />
              <span>{fi ? 'Palauta oletusasetukset' : 'Reset preferences'}</span>
            </button>
            {account && !confirmingDelete && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--signal-danger)] transition-colors cursor-pointer"
              >
                <Trash size={14} weight="bold" />
                <span>{fi ? 'Poista tili' : 'Delete my account'}</span>
              </button>
            )}
          </div>
        )}

        {account && confirmingDelete && (
          <div className="p-3 rounded-lg bg-[var(--signal-danger-faint)] border border-[var(--signal-danger)]/30 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
              <Warning
                size={15}
                weight="duotone"
                className="text-[var(--signal-danger)] shrink-0 mt-0.5"
              />
              <span>
                {fi
                  ? 'Poistaa tilisi, profiilikuvasi, autotallisi, tankkauslokisi ja pisteesi pysyvästi. Tätä ei voi perua.'
                  : 'Permanently deletes your account, avatar, garage, fill-up log, and points. This cannot be undone.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => void handleDeleteMyAccount()}
                className="flex-1 min-h-[44px] rounded-lg text-xs font-bold bg-[var(--signal-danger)] text-[var(--on-accent)] hover:brightness-110 transition cursor-pointer disabled:opacity-50"
              >
                {deletingAccount
                  ? fi
                    ? 'Poistetaan...'
                    : 'Deleting...'
                  : fi
                  ? 'Poista tili pysyvästi'
                  : 'Permanently delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="px-3 min-h-[44px] rounded-lg text-xs font-semibold bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {fi ? 'Peruuta' : 'Cancel'}
              </button>
            </div>
          </div>
        )}

        {/* Quiet Native Footer */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-[12px] text-[var(--text-muted)]">
          <div className="flex items-center justify-between gap-2 flex-wrap">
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
              {fi ? 'Ilmoita viasta tai anna palautetta' : 'Report a bug · GitHub'}
            </a>
            <a
              href="https://github.com/FIMARx/BensaTutka/discussions"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center font-medium text-[var(--text-muted)] hover:text-[var(--accent-text)] hover:underline transition-colors"
            >
              {fi ? 'Ideat ja keskustelu' : 'Ideas & discussion'}
            </a>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span>
              BensaTutka · {fi ? 'Versio' : 'Build'} {__APP_COMMIT__}
            </span>
            {onOpenTab && (
              <span className="inline-flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenTab('privacy')}
                  className="min-h-[44px] inline-flex items-center font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  {fi ? 'Tietosuoja' : 'Privacy'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('terms')}
                  className="min-h-[44px] inline-flex items-center font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  {fi ? 'Käyttöehdot' : 'Terms'}
                </button>
              </span>
            )}
          </div>
          <div>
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
