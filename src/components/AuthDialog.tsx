import React, { useEffect, useRef } from 'react';
import { ShieldCheck, X } from '@phosphor-icons/react';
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
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let startedOutside = false;
    const onDown = (e: PointerEvent) => {
      startedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (startedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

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
        ? 'Sähköpostivahvistettu tili estää trollihinnat ja tallentaa XP:si sekä asemakruunusi.'
        : 'A verified email account keeps fake troll prices out and saves your XP & Station Crowns.'
      : fi
      ? 'Vahvistettu tili pitää hintatiedot luotettavina kaikille Suomen kuskeille.'
      : 'Verified accounts keep live prices accurate and troll-free across Finland.';

  const resolvedMode: AuthPanelMode =
    initialMode ?? (reason === 'recovery' ? 'recovery' : 'signin');

  return (
    <dialog
      ref={dialogRef}
      className="bt-dialog"
      aria-labelledby="auth-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)]">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--signal-best)]">
            <ShieldCheck size={14} weight="duotone" />
            <span>{fi ? 'Vahvistettu tili vaaditaan' : 'Verified account required'}</span>
          </div>
          <h1 id="auth-dialog-title" className="text-base font-bold text-[var(--text-primary)] mt-0.5">
            {title}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-snug">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label={fi ? 'Sulje' : 'Close'}
          className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      <div className="p-4">
        {open && (
          <AuthFormPanel
            key={`${reason}-${resolvedMode}`}
            lang={lang}
            initialMode={resolvedMode}
            onAuthenticated={() => {
              dialogRef.current?.close();
              onAuthenticated();
            }}
            onPasswordUpdated={() => {
              dialogRef.current?.close();
              onPasswordUpdated?.();
            }}
          />
        )}
      </div>
    </dialog>
  );
};
