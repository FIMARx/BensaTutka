import React from 'react';
import { WifiOff } from 'lucide-react';
import type { Language } from '../i18n/translations';

/** Without this, a failed connection would look as if nobody had reported any prices. */
export const ConnectionNotice: React.FC<{
  hasPrices: boolean;
  onRetry: () => void;
  lang: Language;
}> = ({ hasPrices, onRetry, lang }) => {
  const fi = lang === 'fi';
  return (
    <div
      role="status"
      className="m-3 p-3 rounded-xl bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] flex items-center gap-3"
    >
      <WifiOff className="w-4 h-4 text-[var(--signal-warn)] shrink-0" />
      <div className="flex-1 min-w-0 text-xs">
        <div className="font-bold text-[var(--text-primary)]">
          {fi ? 'Live-hintoihin ei saada yhteyttä' : 'Live prices can’t be reached right now'}
        </div>
        <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
          {hasPrices
            ? fi
              ? 'Näet viimeksi ladatut hinnat. Yritämme uudelleen automaattisesti.'
              : 'You see the prices that were loaded last. We keep trying automatically.'
            : fi
            ? 'Asemat ja reitit toimivat ilman hintojakin. Yritämme uudelleen automaattisesti.'
            : 'Stations and routes work without prices too. We keep trying automatically.'}
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="px-3 h-8 rounded-lg text-xs font-bold bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer shrink-0"
      >
        {fi ? 'Yritä uudelleen' : 'Try again'}
      </button>
    </div>
  );
};
