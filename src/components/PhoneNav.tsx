import React from 'react';
import { MapTrifold, Plus, RoadHorizon, Trophy, UserCircle } from '@phosphor-icons/react';
import type { ActiveTab } from '../types/fuel';
import type { Language, Translations } from '../i18n/translations';

interface PhoneNavProps {
  activeTab: ActiveTab;
  hasRoute: boolean;
  hasUnreadLounge?: boolean;
  lang: Language;
  t: Translations;
  onOpen: (tab: ActiveTab) => void;
  onReport: () => void;
}

/** The five buttons for the thumb: below the page, or at the left when the phone lies on its side. */
export const PhoneNav: React.FC<PhoneNavProps> = ({
  activeTab,
  hasRoute,
  hasUnreadLounge = false,
  lang,
  t,
  onOpen,
  onReport,
}) => {
  // The pages that are opened from "Me" belong to it; public driver profiles and Lounge belong to Ranks
  const current =
    activeTab === 'driver' || activeTab === 'lounge'
      ? 'ranks'
      : activeTab === 'map' || activeTab === 'route' || activeTab === 'ranks'
      ? activeTab
      : 'me';
  const itemClass =
    'relative flex flex-col items-center justify-center gap-0.5 min-w-0 min-h-[58px] text-xs cursor-pointer';

  const page = (id: ActiveTab, label: string, Icon: typeof MapTrifold, dot = false) => {
    const isActive = current === id;
    return (
      <button
        type="button"
        onClick={() => onOpen(id)}
        aria-current={isActive ? 'page' : undefined}
        className={`${itemClass} ${
          isActive ? 'text-[var(--accent-text)] font-semibold' : 'text-[var(--text-secondary)] font-medium'
        }`}
      >
        <span className="h-7 inline-flex items-center">
          <Icon size={23} weight={isActive ? 'duotone' : 'regular'} />
        </span>
        <span>{label}</span>
        {dot && (
          <span
            aria-hidden="true"
            className="absolute top-2 left-1/2 ml-3 w-2 h-2 rounded-full bg-[var(--accent-primary)]"
          />
        )}
      </button>
    );
  };

  return (
    <nav
      aria-label={lang === 'fi' ? 'Päävalikko' : 'Primary navigation'}
      className="shrink-0 z-20 grid grid-cols-5 sideways:grid-cols-1 sideways:auto-rows-fr sideways:order-first sideways:w-[calc(64px+env(safe-area-inset-left))] bg-[var(--bg-surface)] border-t sideways:border-t-0 sideways:border-r border-[var(--border-subtle)] pb-[env(safe-area-inset-bottom)] sideways:pl-[env(safe-area-inset-left)]"
    >
      {page('map', t.navMap, MapTrifold)}
      {page('route', t.navRoute, RoadHorizon, hasRoute)}
      <button type="button" onClick={onReport} className={`${itemClass} font-semibold text-[var(--text-primary)]`}>
        <span className="inline-flex items-center justify-center w-9 h-7 rounded-[10px] bg-[var(--accent-primary)] text-[var(--on-accent)]">
          <Plus size={18} weight="bold" />
        </span>
        <span>{t.navReport}</span>
      </button>
      {page('ranks', t.navRanks, Trophy, hasUnreadLounge)}
      {page('me', t.navMe, UserCircle)}
    </nav>
  );
};
