import React, { useState } from 'react';
import type { Loadable, LoadProblem } from '../engine/loadable';
import { useLoadable } from '../hooks/useLoadable';
import type { Language } from '../i18n/translations';

const buttonClass =
  'inline-flex items-center justify-center px-4 h-11 rounded-xl text-sm font-semibold cursor-pointer';

interface LoadingNoteProps {
  problem: LoadProblem | null;
  /** What is on its way, for example "Ladataan asemia…" */
  waiting: string;
  lang: Language;
  onRetry: () => void;
  onClose?: () => void;
}

/** Stands where a part of the app will be, and says what to do when it does not come. */
export const LoadingNote: React.FC<LoadingNoteProps> = ({ problem, waiting, lang, onRetry, onClose }) => {
  const fi = lang === 'fi';
  const isOld = problem === 'updated';
  const [title, advice] = isOld
    ? fi
      ? ['Sovellus on päivittynyt', 'Lataa se uudelleen, niin saat uuden version.']
      : ['The app has been updated', 'Reload it to get the new version.']
    : fi
    ? ['Sivua ei voitu ladata', 'Tarkista yhteytesi.']
    : ['Could not load this page', 'Check your connection.'];
  return (
    <div
      role={problem ? 'alert' : 'status'}
      // The checks in tests/phones look for it
      data-part={problem ?? 'loading'}
      className="px-6 py-10 text-center text-sm text-[var(--text-secondary)]"
    >
      {problem ? (
        <>
          <p className="text-base font-bold text-[var(--text-primary)]">{title}</p>
          <p className="mt-1">{advice}</p>
        </>
      ) : (
        waiting
      )}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {problem && (
          <button
            type="button"
            onClick={isOld ? () => window.location.reload() : onRetry}
            className={`${buttonClass} bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]`}
          >
            {isOld ? (fi ? 'Lataa uudelleen' : 'Reload') : fi ? 'Yritä uudelleen' : 'Try again'}
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`${buttonClass} border border-[var(--border-strong)] text-[var(--text-primary)]`}
          >
            {fi ? 'Sulje' : 'Close'}
          </button>
        )}
      </div>
    </div>
  );
};

interface LazyTabProps<P extends object> {
  page: Loadable<React.ComponentType<P>>;
  props: P;
  lang: Language;
}

/** A page of the app that is loaded when it is opened for the first time. */
export function LazyTab<P extends object>({ page, props, lang }: LazyTabProps<P>) {
  const { value: Page, problem } = useLoadable(page);
  if (Page) return <Page {...props} />;
  return (
    <LoadingNote
      problem={problem}
      waiting={lang === 'fi' ? 'Ladataan…' : 'Loading…'}
      lang={lang}
      onRetry={() => void page.load()}
    />
  );
}

interface LazyDialogProps<P extends object> extends LazyTabProps<P> {
  open: boolean;
  /** Without it a dialog that does not load stays away silently. */
  onClose?: () => void;
}

/** The same for what opens over the page. Once it was open it stays, so that it can close properly. */
export function LazyDialog<P extends object>({ page, props, lang, open, onClose }: LazyDialogProps<P>) {
  const [wasOpen, setWasOpen] = useState(open);
  if (open && !wasOpen) setWasOpen(true);
  const { value: Page, problem } = useLoadable(page, open);
  if (Page) return wasOpen ? <Page {...props} /> : null;
  if (!open || !onClose) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[rgba(6,7,9,0.72)]">
      <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)]">
        <LoadingNote
          problem={problem}
          waiting={lang === 'fi' ? 'Ladataan…' : 'Loading…'}
          lang={lang}
          onRetry={() => void page.load()}
          onClose={onClose}
        />
      </div>
    </div>
  );
}
