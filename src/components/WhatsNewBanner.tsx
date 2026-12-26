import React, { useState } from 'react';
import { CaretDown, CaretUp, Sparkle, X } from '@phosphor-icons/react';
import { markReleaseSeen, readSeenReleaseId, unseenRelease } from '../engine/whatsNew';
import type { Language } from '../i18n/translations';

interface WhatsNewBannerProps {
  lang: Language;
}

/** Compact once-per-release changelog card (ported from DigiKaveri whats-new.js). */
export const WhatsNewBanner: React.FC<WhatsNewBannerProps> = ({ lang }) => {
  const fi = lang === 'fi';
  const [release, setRelease] = useState(() => unseenRelease(readSeenReleaseId()));
  const [expanded, setExpanded] = useState(false);

  if (!release) return null;

  const dismiss = () => {
    markReleaseSeen(release.id);
    setRelease(null);
  };

  const items = fi ? release.itemsFi : release.itemsEn;

  return (
    <section
      aria-label={fi ? 'Uutta BensaTutkassa' : "What's new in BensaTutka"}
      className="mx-3 mt-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 pl-3 pr-1">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex-1 min-w-0 min-h-[44px] flex items-center gap-2 text-left cursor-pointer"
        >
          <Sparkle size={15} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
          <span className="text-xs font-bold text-[var(--text-primary)] truncate">
            {fi ? `Uutta: ${release.titleFi}` : `New: ${release.titleEn}`}
          </span>
          {expanded ? (
            <CaretUp size={13} weight="bold" className="text-[var(--text-muted)] shrink-0" />
          ) : (
            <CaretDown size={13} weight="bold" className="text-[var(--text-muted)] shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={dismiss}
          aria-label={fi ? 'Sulje uutuudet' : 'Dismiss release notes'}
          className="inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
        >
          <X size={15} weight="bold" />
        </button>
      </div>

      {expanded && (
        <div className="px-3.5 pb-3 pt-1 border-t border-[var(--border-subtle)] space-y-2">
          <ul className="space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
            {items.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-[var(--accent-text)] font-bold shrink-0">•</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={dismiss}
            className="w-full min-h-[44px] rounded-lg text-xs font-bold bg-[var(--accent-primary-soft)] text-[var(--accent-text)] cursor-pointer"
          >
            {fi ? 'Selvä, kiitos!' : 'Got it!'}
          </button>
        </div>
      )}
    </section>
  );
};
