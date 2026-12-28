import React from 'react';
import { ShieldCheck, X } from '@phosphor-icons/react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { Language } from '../i18n/translations';
import { AuthFormPanel, type AuthPanelMode } from './AuthFormPanel';

export type AuthGateReason = 'report' | 'vote' | 'perk' | 'general' | 'recovery';

interface AuthDialogProps {
  open: boolean;
  reason: AuthGateReason;
  initialMode?: AuthPanelMode;
  lang: Language;
  onClose: () => void;
  onAuthenticated: () => void;
  onPasswordUpdated?: () => void;
}

export const AuthDialog: React.FC<AuthDialogProps> = ({
  open,
  reason,
  initialMode,
  lang,
  onClose,
  onAuthenticated,
  onPasswordUpdated,
}) => {
  const fi = lang === 'fi';
  const dialogRef = useModalDialog(open, onClose);

  const title =
    reason === 'recovery'
      ? fi
        ? 'Aseta uusi salasana'
        : 'Set a new password'
      : reason === 'report'
      ? fi
        ? 'Kirjaudu ilmoittaaksesi hintoja'
        : 'Sign in to report pump prices'
      : reason === 'vote'
      ? fi
        ? 'Kirjaudu vahvistaaksesi hintoja'
        : 'Sign in to verify prices'
      : reason === 'perk'
      ? fi
        ? 'Kirjaudu päivittääksesi palveluita'
        : 'Sign in to update station perks'
      : fi
      ? 'Kirjaudu BensaTutkaan'
      : 'Sign in to BensaTutka';

  const subtitle =
    reason === 'recovery'
      ? fi
        ? 'Vahvistettu salasanan palautuslinkki.'
        : 'Verified password recovery session.'
      : reason === 'report'
      ? fi
        ? 'Sähköpostivahvistettu tili estää trollitilit ja tallentaa pisteesi sekä asemakruunusi.'
        : 'A verified email account keeps fake accounts out and saves your points & Station Crowns.'
      : fi
      ? 'Vahvistettu tili pitää hintatiedot luotettavina kaikille Suomen kuskeille.'
      : 'Verified accounts keep live prices accurate and troll-free across Finland.';

  const resolvedMode: AuthPanelMode =
    initialMode ?? (reason === 'recovery' ? 'recovery' : 'signin');

  const handleBodyFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    const target = e.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      window.setTimeout(() => {
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 150);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="bt-dialog"
      aria-labelledby="auth-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="shrink-0 flex items-start justify-between gap-3 px-4 py-3 border-b border-[var(--border-subtle)]">
        <div className="min-w-0">
          {reason !== 'recovery' && (
            <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--signal-best)]">
              <ShieldCheck size={14} weight="duotone" />
              <span>{fi ? 'Vahvistettu tili vaaditaan' : 'Verified account required'}</span>
            </div>
          )}
          <h1 id="auth-dialog-title" className="text-base font-bold text-[var(--text-primary)] mt-0.5">
            {title}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-snug [@media(max-height:520px)]:hidden">
            {subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label={fi ? 'Sulje' : 'Close'}
          className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
        >
          <X size={18} weight="bold" />
        </button>
      </div>

      <div
        onFocusCapture={handleBodyFocus}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-8"
      >
        {open && (
          <AuthFormPanel
            key={`${reason}-${resolvedMode}`}
            lang={lang}
            initialMode={resolvedMode}
            onAuthenticated={onAuthenticated}
            onPasswordUpdated={onPasswordUpdated}
          />
        )}
      </div>
    </dialog>
  );
};
