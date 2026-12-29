import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowSquareOut,
  CarProfile,
  Check,
  Copy,
  Crown,
  Fire,
  Flag,
  MapPin,
  Medal,
  PencilSimple,
  Prohibit,
  ShareNetwork,
  ShieldCheck,
  Sparkle,
  Trophy,
  X,
} from '@phosphor-icons/react';
import { clearLocalDraft, readLocalDraft, writeLocalDraft } from '../engine/drafts';
import {
  MAX_BIO_LENGTH,
  MAX_CAR_LABEL_LENGTH,
  MAX_SOCIALS,
  MAX_TOWN_LENGTH,
  SOCIAL_PLATFORMS,
  buildSocialUrl,
  computeDriverAccuracy,
  computePrestigeBadges,
  profileLink,
  toPublicBadgeStats,
  validateDriverPageDraft,
  type DriverPageDraft,
  type DriverReportReason,
  type PrestigeBadgeTone,
  type PublicDriverProfile,
  type SocialPlatformId,
} from '../engine/driverProfile';
import {
  BADGE_DEFINITIONS,
  getBadgeStarProgress,
  getDriverProgress,
} from '../engine/gamification';
import type { Language } from '../i18n/translations';
import {
  blockDriverProfile,
  fetchDriverProfile,
  reportDriverProfile,
  saveDriverProfile,
} from '../services/driverProfileDb';
import { AchievementBadgeTile, DriverAvatar, RankCrest } from './RankBadges';
import { SocialBrandIcon, socialBrandBorder } from './SocialBrandBadge';
import { ToggleSwitch } from './ToggleSwitch';

const PRESTIGE_TONE_CLASS: Record<PrestigeBadgeTone, string> = {
  gold: 'bg-[var(--bg-elevated)] border-[var(--signal-gold)] text-[var(--signal-gold)]',
  silver: 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]',
  bronze: 'bg-[var(--signal-warn-bg)] border-[var(--signal-warn-border)] text-[var(--signal-warn)]',
  emerald: 'bg-[var(--signal-best-faint)] border-[var(--signal-best-border)] text-[var(--signal-best)]',
  sky: 'bg-[var(--bg-elevated)] border-[var(--signal-sky)] text-[var(--signal-sky)]',
  violet: 'bg-[var(--accent-primary-faint)] border-[var(--accent-primary)] text-[var(--accent-text)]',
};

interface DriverProfileViewProps {
  handle: string;
  isSignedIn: boolean;
  activeCarLabel?: string;
  lang: Language;
  onBack: () => void;
  onSignIn: () => void;
  onNotify: (fi: string, en: string) => void;
  onBlockChanged?: (handle: string, blocked: boolean) => void;
}

function formatMemberSince(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleDateString(lang === 'fi' ? 'fi-FI' : 'en-GB', {
    month: 'short',
    year: 'numeric',
  });
}

export const DriverProfileView: React.FC<DriverProfileViewProps> = ({
  handle,
  isSignedIn,
  activeCarLabel,
  lang,
  onBack,
  onSignIn,
  onNotify,
  onBlockChanged,
}) => {
  const fi = lang === 'fi';
  const [status, setStatus] = useState<'loading' | 'ready' | 'not_found' | 'error'>('loading');
  const [profile, setProfile] = useState<PublicDriverProfile | null>(null);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DriverPageDraft>({
    bio: '',
    homeTown: '',
    carLabel: '',
    socials: {},
    socialsPublic: false,
  });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState<DriverReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const loadSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setStatus('loading');
    const res = await fetchDriverProfile(handle);
    if (!mountedRef.current || seq !== loadSeqRef.current) return;
    if (res.ok) {
      setProfile(res.profile);
      setStatus('ready');
    } else if (res.error === 'not_found') {
      setProfile(null);
      setStatus('not_found');
    } else {
      setProfile(null);
      setStatus('error');
    }
  }, [handle]);

  useEffect(() => {
    setEditing(false);
    setReporting(false);
    void load();
  }, [load]);

  const startEdit = () => {
    if (!profile) return;
    const savedBio = readLocalDraft(`profile-bio:${profile.handle}`, profile.handle);
    setDraft({
      bio: savedBio || profile.bio,
      homeTown: profile.homeTown,
      carLabel: profile.carLabel,
      socials: { ...profile.socials },
      socialsPublic: profile.socialsPublic,
    });
    setSaveError(null);
    setEditing(true);
  };

  useEffect(() => {
    if (!editing || !profile) return;
    writeLocalDraft(`profile-bio:${profile.handle}`, profile.handle, draft.bio);
  }, [editing, profile, draft.bio]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const checked = validateDriverPageDraft(draft, lang);
    if (!checked.ok) {
      setSaveError(checked.error);
      return;
    }
    setSaving(true);
    setSaveError(null);
    const res = await saveDriverProfile(checked.clean);
    if (!mountedRef.current) return;
    setSaving(false);
    if (!res.ok) {
      setSaveError(
        res.error === 'email_not_verified'
          ? fi
            ? 'Vahvista sähköpostisi ensin asetuksista.'
            : 'Verify your email in Settings first.'
          : res.error === 'bio_no_links'
          ? fi
            ? 'Esittelytekstissä ei voi olla linkkejä.'
            : 'Links are not allowed in the bio.'
          : res.error === 'text_not_allowed'
          ? fi
            ? 'Teksti sisältää kiellettyjä sanoja.'
            : 'Text contains words that are not allowed.'
          : fi
          ? 'Profiilia ei voitu tallentaa. Yritä uudelleen.'
          : 'Could not save profile. Please try again.'
      );
      return;
    }
    if (profile) clearLocalDraft(`profile-bio:${profile.handle}`);
    setEditing(false);
    onNotify('Profiili tallennettu', 'Profile saved');
    void load();
  };

  const handleShare = async () => {
    if (!profile) return;
    const url = profileLink(window.location.origin, profile.handle);
    const title = `${profile.handle} · BensaTutka`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      onNotify('Profiililinkki kopioitu', 'Profile link copied');
    } catch {
      // Cancelled share or unavailable clipboard
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || reportBusy) return;
    setReportBusy(true);
    const res = await reportDriverProfile(profile.handle, reportReason, reportDetails);
    if (!mountedRef.current) return;
    setReportBusy(false);
    if (res.ok) {
      setReporting(false);
      setReportDetails('');
      onNotify('Ilmianto lähetetty. Kiitos!', 'Report submitted. Thank you!');
      void load();
    } else {
      onNotify(
        'Ilmiantoa ei voitu lähettää. Tarkista kirjautuminen.',
        'Could not send report. Check your sign-in.'
      );
    }
  };

  const handleToggleBlock = async () => {
    if (!profile || blockBusy) return;
    const nextBlock = !profile.isBlocked;
    setBlockBusy(true);
    const res = await blockDriverProfile(profile.handle, nextBlock);
    if (!mountedRef.current) return;
    setBlockBusy(false);
    if (res.ok) {
      setProfile((prev) => (prev ? { ...prev, isBlocked: res.blocked } : prev));
      onBlockChanged?.(profile.handle, res.blocked);
      onNotify(
        res.blocked ? `${profile.handle} estetty` : `Esto poistettu: ${profile.handle}`,
        res.blocked ? `Blocked ${profile.handle}` : `Unblocked ${profile.handle}`
      );
    }
  };

  const progress = useMemo(
    () => (profile ? getDriverProgress(profile.xp) : null),
    [profile]
  );
  const accuracy = useMemo(
    () => (profile ? computeDriverAccuracy(profile.judgedRight, profile.judgedWrong) : null),
    [profile]
  );
  const earnedBadges = useMemo(() => {
    if (!profile) return [];
    const stats = toPublicBadgeStats(profile);
    return BADGE_DEFINITIONS.map((b) => getBadgeStarProgress(b, stats, profile.crownsCount)).filter(
      (bp) => bp.stars > 0
    );
  }, [profile]);

  const prestigeBadges = useMemo(
    () => (profile ? computePrestigeBadges(profile, lang) : []),
    [profile, lang]
  );

  const activeSocialEntries = useMemo(() => {
    if (!profile) return [];
    return SOCIAL_PLATFORMS.flatMap((spec) => {
      const value = profile.socials[spec.id];
      return value ? [{ spec, handle: value, url: buildSocialUrl(spec.id, value) }] : [];
    });
  }, [profile]);

  const filledDraftSocialsCount = useMemo(
    () =>
      Object.values(draft.socials).filter((v) => typeof v === 'string' && v.trim().length > 0)
        .length,
    [draft.socials]
  );

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Header Bar */}
      <section className="px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={fi ? 'Takaisin' : 'Back'}
            className="w-11 h-11 -ml-2 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
          >
            <ArrowLeft size={20} weight="bold" />
          </button>
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold tracking-tight truncate">
              {profile?.handle ?? handle}
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              {fi ? 'Kuskiprofiili' : 'Driver profile'}
            </p>
          </div>
        </div>

        {profile && (
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label={fi ? 'Jaa profiili' : 'Share profile'}
            title={fi ? 'Jaa profiililinkki' : 'Share profile link'}
            className="w-11 h-11 -mr-2 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
          >
            <ShareNetwork size={19} />
          </button>
        )}
      </section>

      {status === 'loading' && (
        <section className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
          {fi ? 'Ladataan kuskiprofiilia…' : 'Loading driver profile…'}
        </section>
      )}

      {status === 'not_found' && (
        <section className="px-4 py-10 text-center space-y-2">
          <div className="text-sm font-bold text-[var(--text-primary)]">
            {fi ? 'Kuskia ei löytynyt' : 'Driver not found'}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {fi
              ? `Nimimerkkiä ”${handle}” ei löytynyt BensaTutkasta.`
              : `No driver named "${handle}" was found on BensaTutka.`}
          </p>
        </section>
      )}

      {status === 'error' && (
        <section className="px-4 py-10 text-center space-y-3">
          <div className="text-sm font-bold text-[var(--text-primary)]">
            {fi ? 'Profiilia ei voitu ladata' : 'Could not load profile'}
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="px-4 h-11 rounded-xl text-xs font-bold bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer"
          >
            {fi ? 'Yritä uudelleen' : 'Try again'}
          </button>
        </section>
      )}

      {status === 'ready' && profile && progress && (
        <>
          {/* Hero Card */}
          <section className="px-4 py-4 space-y-3.5">
            <div className="flex items-start gap-3.5">
              <DriverAvatar
                handle={profile.handle}
                avatarDataUrl={profile.avatarUrl ?? undefined}
                tier={progress.tier.id}
                size="lg"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h1 className="text-lg font-extrabold leading-tight break-words">
                    {profile.handle}
                  </h1>
                  <RankCrest tier={progress.tier.id} size={20} />
                  {profile.isSelf && (
                    <span className="text-[12px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent-primary)] text-[var(--on-accent)]">
                      {fi ? 'Sinä' : 'You'}
                    </span>
                  )}
                </div>

                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  LVL {progress.level} · {fi ? progress.fullTierLabelFi : progress.fullTierLabelEn}
                </div>

                <div className="text-[12px] text-[var(--text-muted)]">
                  {fi ? 'Liittynyt' : 'Member since'} {formatMemberSince(profile.memberSince, lang)}
                </div>

                {(profile.homeTown || profile.carLabel) && !profile.isBlocked && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {profile.homeTown && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)]">
                        <MapPin size={12} className="text-[var(--accent-text)] shrink-0" />
                        <span>{profile.homeTown}</span>
                      </span>
                    )}
                    {profile.carLabel && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)]">
                        <CarProfile size={12} className="text-[var(--text-muted)] shrink-0" />
                        <span>{profile.carLabel}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Prestige Honor Badges (Top #1..#100 in Finland, Weekly #1, Crown Legend, Founding 2026) */}
            {prestigeBadges.length > 0 && !profile.isBlocked && (
              <div className="flex flex-wrap gap-1.5">
                {prestigeBadges.map((badge) => {
                  const Icon =
                    badge.icon === 'trophy'
                      ? Trophy
                      : badge.icon === 'crown'
                      ? Crown
                      : badge.icon === 'flame'
                      ? Fire
                      : badge.icon === 'sparkle'
                      ? Sparkle
                      : Medal;
                  return (
                    <span
                      key={badge.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold shadow-[var(--shadow-sm)] ${PRESTIGE_TONE_CLASS[badge.tone]}`}
                    >
                      <Icon size={14} weight="fill" className="shrink-0" />
                      <span>{badge.label}</span>
                      {badge.sublabel && (
                        <span className="font-telemetry opacity-80">{badge.sublabel}</span>
                      )}
                    </span>
                  );
                })}
              </div>
            )}

            {profile.isBlocked ? (
              <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                <div className="text-xs text-[var(--text-secondary)]">
                  {fi
                    ? 'Olet estänyt tämän kuskin. Profiilin tekstit on piilotettu.'
                    : 'You blocked this driver. Their profile text and links are hidden.'}
                </div>
                <button
                  type="button"
                  disabled={blockBusy}
                  onClick={() => void handleToggleBlock()}
                  className="px-3 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer shrink-0"
                >
                  {fi ? 'Poista esto' : 'Unblock'}
                </button>
              </div>
            ) : (
              <>
                {profile.bio && (
                  <p className="text-xs text-[var(--text-primary)] leading-relaxed bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 break-words">
                    {profile.bio}
                  </p>
                )}

                {profile.isSelf && profile.isHidden && (
                  <div className="px-3 py-2 rounded-xl bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-xs text-[var(--signal-warn)]">
                    {fi
                      ? 'Esittelytekstisi ja somet on piilotettu tilapäisesti muiden käyttäjien ilmiantojen vuoksi.'
                      : 'Your bio and social links are temporarily hidden due to community reports.'}
                  </div>
                )}
              </>
            )}

            {profile.isSelf && !editing && (
              <button
                type="button"
                onClick={startEdit}
                className="w-full min-h-[44px] px-4 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <PencilSimple size={15} weight="bold" />
                <span>{fi ? 'Muokkaa julkista profiilia' : 'Edit public profile'}</span>
              </button>
            )}
          </section>

          {/* Inline Editor for Own Public Profile */}
          {profile.isSelf && editing && (
            <section className="px-4 py-4">
              <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">
                    {fi ? 'Julkisen profiilin tiedot' : 'Public profile details'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    aria-label={fi ? 'Sulje muokkaus' : 'Close editor'}
                    className="w-11 h-11 -mr-2 rounded-xl inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="dp-bio" className="font-semibold text-[var(--text-secondary)]">
                      {fi ? 'Esittely (ei linkkejä)' : 'Bio (no links)'}
                    </label>
                    <span className="font-telemetry text-[12px] text-[var(--text-muted)]">
                      {draft.bio.length}/{MAX_BIO_LENGTH}
                    </span>
                  </div>
                  <textarea
                    id="dp-bio"
                    rows={3}
                    maxLength={MAX_BIO_LENGTH}
                    value={draft.bio}
                    onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                    placeholder={
                      fi
                        ? 'Kerro lyhyesti itsestäsi tai ajoreiteistäsi…'
                        : 'Tell other drivers a bit about yourself…'
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="dp-town"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      {fi ? 'Kotikunta (valinnainen)' : 'Town (optional)'}
                    </label>
                    <input
                      id="dp-town"
                      type="text"
                      maxLength={MAX_TOWN_LENGTH}
                      value={draft.homeTown}
                      onChange={(e) => setDraft({ ...draft, homeTown: e.target.value })}
                      placeholder={fi ? 'esim. Espoo' : 'e.g. Espoo'}
                      className="w-full h-11 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="dp-car"
                        className="text-xs font-semibold text-[var(--text-secondary)]"
                      >
                        {fi ? 'Auto (valinnainen)' : 'Car (optional)'}
                      </label>
                      {activeCarLabel && draft.carLabel !== activeCarLabel && (
                        <button
                          type="button"
                          onClick={() => setDraft({ ...draft, carLabel: activeCarLabel })}
                          className="text-[12px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                        >
                          {fi ? `Käytä: ${activeCarLabel}` : `Use ${activeCarLabel}`}
                        </button>
                      )}
                    </div>
                    <input
                      id="dp-car"
                      type="text"
                      maxLength={MAX_CAR_LABEL_LENGTH}
                      value={draft.carLabel}
                      onChange={(e) => setDraft({ ...draft, carLabel: e.target.value })}
                      placeholder={fi ? 'esim. Seat Toledo' : 'e.g. Seat Toledo'}
                      className="w-full h-11 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45"
                    />
                  </div>
                </div>

                {/* Social handles (username only, max 5) */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-secondary)]">
                      {fi ? 'Sometunnukset (enint. 5)' : 'Social accounts (max 5)'}
                    </span>
                    <span className="font-telemetry text-[12px] text-[var(--text-muted)]">
                      {filledDraftSocialsCount}/{MAX_SOCIALS}
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--text-muted)] leading-snug">
                    {fi
                      ? 'Kirjoita pelkkä käyttäjänimi — sovellus muodostaa linkin turvallisesti itse.'
                      : 'Enter only your username — BensaTutka builds the link safely.'}
                  </p>

                  <div className="grid grid-cols-1 gap-2">
                    {SOCIAL_PLATFORMS.map((spec) => {
                      const val = draft.socials[spec.id] ?? '';
                      const disabled = !val.trim() && filledDraftSocialsCount >= MAX_SOCIALS;
                      return (
                        <div key={spec.id} className="flex items-center gap-2">
                          <label
                            htmlFor={`dp-social-${spec.id}`}
                            className="w-28 inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] shrink-0"
                          >
                            <SocialBrandIcon platform={spec.id} size={22} />
                            <span className="truncate">{spec.label}</span>
                          </label>
                          <input
                            id={`dp-social-${spec.id}`}
                            type="text"
                            maxLength={40}
                            disabled={disabled}
                            value={val}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                socials: {
                                  ...draft.socials,
                                  [spec.id]: e.target.value,
                                } as Partial<Record<SocialPlatformId, string>>,
                              })
                            }
                            placeholder={`@${spec.placeholder}`}
                            className="flex-1 min-w-0 h-11 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:opacity-40 focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {fi ? 'Näytä somet kaikille' : 'Show socials to everyone'}
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        {fi
                          ? 'Oletuksena vain kirjautuneet kuskit näkevät linkkisi'
                          : 'By default only signed-in drivers can see your social links'}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={draft.socialsPublic}
                      onChange={(checked) => setDraft({ ...draft, socialsPublic: checked })}
                    />
                  </label>
                </div>

                {saveError && (
                  <p role="alert" className="text-xs font-semibold text-[var(--signal-danger)]">
                    {saveError}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check size={15} weight="bold" />
                    <span>{saving ? (fi ? 'Tallennetaan…' : 'Saving…') : fi ? 'Tallenna' : 'Save'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-4 min-h-[44px] rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    {fi ? 'Peruuta' : 'Cancel'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Public Stats Grid */}
          <section className="px-4 py-4 space-y-2.5">
            <h3 className="text-xs font-bold text-[var(--text-secondary)]">
              {fi ? 'Tilastot' : 'Driver stats'}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                <div className="text-[12px] text-[var(--text-muted)]">
                  {fi ? 'Hintatarkistukset' : 'Price checks'}
                </div>
                <div className="font-telemetry text-lg font-extrabold text-[var(--text-primary)] mt-0.5">
                  {profile.reportsCount.toLocaleString(fi ? 'fi-FI' : 'en-US')}
                </div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {profile.weeklyUpdates} {fi ? 'tällä viikolla' : 'this week'}
                </div>
              </div>

              <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                <div className="flex items-center gap-1 text-[12px] text-[var(--text-muted)]">
                  <ShieldCheck size={13} className="text-[var(--signal-best)] shrink-0" />
                  <span>{fi ? 'Tarkkuus' : 'Accuracy'}</span>
                </div>
                <div className="font-telemetry text-lg font-extrabold text-[var(--text-primary)] mt-0.5">
                  {accuracy !== null ? `${accuracy} %` : '—'}
                </div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {profile.judgedRight > 0
                    ? fi
                      ? `${profile.judgedRight} vahvistettua`
                      : `${profile.judgedRight} confirmed`
                    : fi
                    ? 'Ei vielä arvioitu'
                    : 'Not judged yet'}
                </div>
              </div>

              <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                <div className="flex items-center gap-1 text-[12px] text-[var(--text-muted)]">
                  <Crown size={13} weight="fill" className="text-[var(--signal-gold)] shrink-0" />
                  <span>{fi ? 'Asemakruunut' : 'Station crowns'}</span>
                </div>
                <div className="font-telemetry text-lg font-extrabold text-[var(--text-primary)] mt-0.5">
                  {profile.crownsCount}
                </div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {fi ? '30 pv aikana' : 'last 30 days'}
                </div>
              </div>

              <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                <div className="flex items-center gap-1 text-[12px] text-[var(--text-muted)]">
                  <Fire size={13} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
                  <span>{fi ? 'Aktiivisuus' : 'Activity'}</span>
                </div>
                <div className="font-telemetry text-lg font-extrabold text-[var(--text-primary)] mt-0.5">
                  {profile.streakDays} {fi ? 'pv' : 'd'}
                </div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {profile.citiesCount}{' '}
                  {fi
                    ? profile.citiesCount === 1
                      ? 'kunta'
                      : 'kuntaa'
                    : profile.citiesCount === 1
                    ? 'town'
                    : 'towns'}
                </div>
              </div>
            </div>
          </section>

          {/* Social Links */}
          {!profile.isBlocked && (activeSocialEntries.length > 0 || profile.isSelf) && (
            <section className="px-4 py-4 space-y-2.5">
              <h3 className="text-xs font-bold text-[var(--text-secondary)]">
                {fi ? 'Somelinkit' : 'Social links'}
              </h3>

              {profile.isSelf && !profile.socialsUnlocked && (
                <p className="text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 leading-snug">
                  {fi
                    ? `Somelinkit tulevat muiden näkyviin, kun sähköpostisi on vahvistettu ja vielä ${profile.confirmedChecksNeeded} ${
                        profile.confirmedChecksNeeded === 1 ? 'hintatarkistuksesi' : 'hintatarkistustasi'
                      } on vahvistettu.`
                    : `Social links become visible to others once your email is verified and ${profile.confirmedChecksNeeded} more of your checks are confirmed.`}
                </p>
              )}

              {activeSocialEntries.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {activeSocialEntries.map(({ spec, handle: socialHandle, url }) => {
                    const ringColor = socialBrandBorder(spec.id);
                    const content = (
                      <>
                        <SocialBrandIcon platform={spec.id} size={26} />
                        <span className="flex flex-col leading-tight min-w-0 text-left">
                          <span className="text-[12px] font-medium text-[var(--text-muted)]">
                            {spec.label}
                          </span>
                          <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {url ? `@${socialHandle}` : socialHandle}
                          </span>
                        </span>
                        {url ? (
                          <ArrowSquareOut size={14} className="text-[var(--text-muted)] shrink-0 ml-0.5" />
                        ) : (
                          <Copy size={14} className="text-[var(--text-muted)] shrink-0 ml-0.5" />
                        )}
                      </>
                    );
                    const cls =
                      'inline-flex items-center gap-2 pl-2 pr-3 py-1.5 min-h-[44px] rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border text-xs transition-colors max-w-full';
                    return url ? (
                      <a
                        key={spec.id}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ borderColor: ringColor }}
                        className={cls}
                      >
                        {content}
                      </a>
                    ) : (
                      <button
                        key={spec.id}
                        type="button"
                        style={{ borderColor: ringColor }}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(socialHandle);
                            onNotify('Discord-tunnus kopioitu', 'Discord handle copied');
                          } catch {
                            // Ignore clipboard error
                          }
                        }}
                        className={`${cls} cursor-pointer`}
                      >
                        {content}
                      </button>
                    );
                  })}
                </div>
              ) : (
                profile.isSelf && (
                  <p className="text-xs text-[var(--text-muted)]">
                    {fi
                      ? 'Sometunnuksia ei ole vielä lisätty.'
                      : 'No social accounts added yet.'}
                  </p>
                )
              )}
            </section>
          )}

          {/* Earned Badges Showcase */}
          {earnedBadges.length > 0 && (
            <section className="px-4 py-4 space-y-2.5">
              <h3 className="text-xs font-bold text-[var(--text-secondary)]">
                {fi ? 'Saavutetut merkit' : 'Earned badges'}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {earnedBadges.map((bp) => (
                  <AchievementBadgeTile key={bp.badge.id} progress={bp} lang={lang} />
                ))}
              </div>
            </section>
          )}

          {/* Report & Block Controls (only when viewing another driver) */}
          {!profile.isSelf && (
            <section className="px-4 py-4 space-y-3">
              {!isSignedIn ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center min-h-[44px] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] underline cursor-pointer"
                >
                  {fi
                    ? 'Kirjaudu sisään ilmiantaaksesi tai estääksesi kuskin'
                    : 'Sign in to report or block this driver'}
                </button>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReporting((v) => !v)}
                      className="flex-1 min-h-[44px] px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--signal-warn)] cursor-pointer transition-colors"
                    >
                      <Flag size={14} />
                      <span>{fi ? 'Ilmianna profiili' : 'Report profile'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={blockBusy}
                      onClick={() => void handleToggleBlock()}
                      className="flex-1 min-h-[44px] px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--signal-danger)] cursor-pointer transition-colors disabled:opacity-50"
                    >
                      <Prohibit size={14} />
                      <span>
                        {profile.isBlocked
                          ? fi
                            ? 'Poista esto'
                            : 'Unblock'
                          : fi
                          ? 'Estä kuski'
                          : 'Block driver'}
                      </span>
                    </button>
                  </div>

                  {reporting && (
                    <form
                      onSubmit={(e) => void handleReportSubmit(e)}
                      className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2.5"
                    >
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        {fi ? 'Miksi ilmiannat tämän profiilin?' : 'Why are you reporting this profile?'}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 'spam', label: fi ? 'Mainonta / spam' : 'Spam / ads' },
                            { id: 'offensive', label: fi ? 'Loukkaava sisältö' : 'Offensive' },
                            { id: 'impersonation', label: fi ? 'Teeskentely' : 'Impersonation' },
                            { id: 'other', label: fi ? 'Muu syy' : 'Other' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setReportReason(opt.id)}
                            className={`min-h-[44px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                              reportReason === opt.id
                                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--accent-primary)]'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        maxLength={200}
                        value={reportDetails}
                        onChange={(e) => setReportDetails(e.target.value)}
                        placeholder={fi ? 'Lisätieto (valinnainen)' : 'Details (optional)'}
                        className="w-full h-11 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base text-[var(--text-primary)]"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={reportBusy}
                          className="flex-1 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--signal-danger)] text-[var(--on-accent)] cursor-pointer disabled:opacity-50"
                        >
                          {fi ? 'Lähetä ilmianto' : 'Send report'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setReporting(false)}
                          className="px-3 min-h-[44px] rounded-xl text-xs font-semibold bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
                        >
                          {fi ? 'Peruuta' : 'Cancel'}
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
};
