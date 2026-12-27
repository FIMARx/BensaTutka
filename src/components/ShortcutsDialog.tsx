import React from 'react';
import { Keyboard, X } from '@phosphor-icons/react';
import { SHORTCUT_HELP_ITEMS } from '../engine/shortcuts';
import { useModalDialog } from '../hooks/useModalDialog';
import type { Language } from '../i18n/translations';

interface ShortcutsDialogProps {
  lang: Language;
  onClose: () => void;
}

/** Desktop keyboard shortcut cheat sheet opened via "?" (ported from DigiKaveri shortcuts.js). */
export const ShortcutsDialog: React.FC<ShortcutsDialogProps> = ({ lang, onClose }) => {
  const fi = lang === 'fi';
  const dialogRef = useModalDialog(true, onClose);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="bt-shortcuts-title"
      className="sheet-dialog w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)] text-[var(--text-primary)] p-5"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Keyboard size={20} weight="duotone" className="text-[var(--accent-text)]" />
            <h3 id="bt-shortcuts-title" className="text-base font-bold text-[var(--text-primary)]">
              {fi ? 'Pikanäppäimet' : 'Keyboard Shortcuts'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={fi ? 'Sulje' : 'Close'}
            className="inline-flex items-center justify-center w-11 h-11 -my-2 -mr-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <dl className="divide-y divide-[var(--border-subtle)] text-xs">
          {SHORTCUT_HELP_ITEMS.map((item) => (
            <div key={item.keys} className="py-2 flex items-center justify-between gap-3">
              <dd className="text-[var(--text-secondary)]">{fi ? item.fi : item.en}</dd>
              <dt className="shrink-0">
                <kbd className="px-2 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-strong)] font-telemetry font-bold text-[var(--text-primary)]">
                  {item.keys}
                </kbd>
              </dt>
            </div>
          ))}
        </dl>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer"
        >
          {fi ? 'Selvä' : 'Got it'}
        </button>
      </div>
    </dialog>
  );
};
