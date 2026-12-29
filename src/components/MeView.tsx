import React from 'react';
import {
  CarProfile,
  CaretRight,
  ChatCircleDots,
  Compass,
  DeviceMobile,
  Gauge,
  GearSix,
  SealPercent,
  SignIn,
  Sparkle,
  UserCircle,
} from '@phosphor-icons/react';
import type { DriverProgress } from '../engine/gamification';
import { useInstall } from '../hooks/useInstall';
import type { Language } from '../i18n/translations';
import type { ActiveTab } from '../types/fuel';
import { DriverAvatar } from './RankBadges';

interface MeViewProps {
  account: { handle: string; avatarDataUrl?: string } | null;
  progress: DriverProgress;
  lang: Language;
  onOpen: (tab: ActiveTab) => void;
  onOpenDriverProfile?: (handle: string) => void;
  onSignIn: () => void;
}

/** The driver's own page on phones: who they are, and the way to everything that is theirs. */
export const MeView: React.FC<MeViewProps> = ({
  account,
  progress,
  lang,
  onOpen,
  onOpenDriverProfile,
  onSignIn,
}) => {
  const fi = lang === 'fi';
  const { kind, install } = useInstall();
  const rows: Array<{ id: ActiveTab; label: string; Icon: typeof Gauge }> = [
    ...(account ? [{ id: 'points' as const, label: fi ? 'Pisteet' : 'Points', Icon: Sparkle }] : []),
    { id: 'drive', label: fi ? 'Ajotila (autonäyttö)' : 'Drive mode (in-car)', Icon: Compass },
    { id: 'lounge', label: fi ? 'Bensabaari (chat)' : 'Driver Lounge (chat)', Icon: ChatCircleDots },
    { id: 'garage', label: fi ? 'Autotalli ja loki' : 'Garage & log', Icon: CarProfile },
    { id: 'discounts', label: fi ? 'Kortit ja edut' : 'Cards and discounts', Icon: SealPercent },
    { id: 'radar', label: fi ? 'Hintatutka ja hälytykset' : 'Price radar and alerts', Icon: Gauge },
    { id: 'settings', label: fi ? 'Asetukset' : 'Settings', Icon: GearSix },
  ];

  return (
    <div className="max-w-xl mx-auto px-4 py-5">
      {account ? (
        <section className="flex items-center gap-4">
          <DriverAvatar
            handle={account.handle}
            avatarDataUrl={account.avatarDataUrl}
            tier={progress.tier.id}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold leading-tight break-words">{account.handle}</h1>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              {fi ? `Taso ${progress.level}` : `Level ${progress.level}`},{' '}
              {fi ? progress.fullTierLabelFi : progress.fullTierLabelEn}
            </p>
            <div
              role="progressbar"
              aria-label={fi ? 'Seuraavaan tasoon' : 'Progress to the next level'}
              aria-valuenow={progress.levelPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-2 h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-[var(--accent-primary)]"
                style={{ width: `${progress.levelPercent}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {progress.levelXpIntoCurrent} / {progress.levelXpRequired} XP
            </p>
          </div>
        </section>
      ) : (
        <section>
          <h1 className="text-xl font-bold">{fi ? 'Oma sivu' : 'Your page'}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {fi
              ? 'Kirjaudu, niin voit ilmoittaa hintoja ja autosi ja etusi säilyvät kaikilla laitteillasi.'
              : 'Sign in to report prices and to keep your cars and discounts on all your devices.'}
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl text-sm font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer"
          >
            <SignIn size={18} weight="bold" />
            <span>{fi ? 'Kirjaudu tai luo tili' : 'Sign in or create an account'}</span>
          </button>
        </section>
      )}

      <nav aria-label={fi ? 'Omat sivut' : 'Your pages'} className="mt-6 border-t border-[var(--border-subtle)]">
        {account && onOpenDriverProfile && (
          <button
            type="button"
            onClick={() => onOpenDriverProfile(account.handle)}
            className="w-full flex items-center gap-3.5 min-h-[56px] text-left text-[15px] font-medium border-b border-[var(--border-subtle)] cursor-pointer"
          >
            <UserCircle size={22} className="shrink-0 text-[var(--accent-text)]" />
            <span className="flex-1">{fi ? 'Julkinen profiili' : 'Public profile'}</span>
            <CaretRight size={16} className="shrink-0 text-[var(--text-muted)]" />
          </button>
        )}
        {rows.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onOpen(id)}
            className="w-full flex items-center gap-3.5 min-h-[56px] text-left text-[15px] font-medium border-b border-[var(--border-subtle)] cursor-pointer"
          >
            <Icon size={22} className="shrink-0 text-[var(--text-secondary)]" />
            <span className="flex-1">{label}</span>
            <CaretRight size={16} className="shrink-0 text-[var(--text-muted)]" />
          </button>
        ))}
      </nav>

      {kind === 'button' && (
        <button
          type="button"
          onClick={() => void install()}
          className="w-full flex items-center gap-3.5 min-h-[56px] text-left text-[15px] font-medium border-b border-[var(--border-subtle)] cursor-pointer"
        >
          <DeviceMobile size={22} className="shrink-0 text-[var(--text-secondary)]" />
          <span className="flex-1">{fi ? 'Asenna sovellus puhelimeen' : 'Install the app on this phone'}</span>
        </button>
      )}
      {kind === 'iphone' && (
        <div className="flex items-center gap-3.5 py-3 border-b border-[var(--border-subtle)]">
          <DeviceMobile size={22} className="shrink-0 text-[var(--text-secondary)]" />
          <div>
            <p className="text-[15px] font-medium">
              {fi ? 'Asenna sovellus puhelimeen' : 'Install the app on this phone'}
            </p>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              {fi
                ? 'Napauta selaimen Jaa-painiketta ja valitse Lisää Koti-valikkoon.'
                : 'Tap Share in your browser, then Add to Home Screen.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
