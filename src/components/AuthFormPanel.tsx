import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle,
  EnvelopeSimple,
  Eye,
  EyeSlash,
  Key,
  ShieldCheck,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  HANDLE_MAX_LENGTH,
  HANDLE_RULE,
  describeAuthError,
  isValidHandle,
} from '../engine/authMessages';
import type { Language } from '../i18n/translations';
import { isSupabaseConfigured } from '../services/supabaseClient';
import {
  resendVerificationEmail,
  sendPasswordResetEmail,
  signInOrSignUpWithPassword,
  updateUserPassword,
} from '../services/bensatutkaDb';
import {
  TurnstileWidget,
  isTurnstileEnabled,
  type TurnstileWidgetHandle,
} from './TurnstileWidget';

export type AuthPanelMode = 'signin' | 'signup' | 'forgot' | 'verify_sent' | 'recovery';

interface AuthFormPanelProps {
  lang: Language;
  initialMode?: AuthPanelMode;
  /** With initialMode "verify_sent": the signed-in driver's own address */
  verifyEmail?: string;
  onAuthenticated?: () => void;
  onPasswordUpdated?: () => void;
}

const SEG_ACTIVE =
  'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]';
const SEG_IDLE =
  'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]';

/** Firefox / LibreWolf 148+ renders a native reveal eye inside password fields that CSS cannot hide. */
function browserHasNativePasswordReveal(): boolean {
  if (typeof navigator === 'undefined') return false;
  const match = navigator.userAgent.match(/Firefox\/(\d+)/i);
  return match !== null && Number(match[1]) >= 148;
}

export const AuthFormPanel: React.FC<AuthFormPanelProps> = ({
  lang,
  initialMode = 'signin',
  verifyEmail,
  onAuthenticated,
  onPasswordUpdated,
}) => {
  const fi = lang === 'fi';
  const [mode, setMode] = useState<AuthPanelMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [handle, setHandle] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const nativePasswordReveal = browserHasNativePasswordReveal();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileWidgetHandle | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  /** Runs one request. Whatever goes wrong ends as a message, never as a button that stays busy. */
  const send = async (request: () => Promise<void>) => {
    setBusy(true);
    try {
      await request();
    } catch (err) {
      setError(describeAuthError(err instanceof Error ? err.message : undefined, lang));
    } finally {
      setBusy(false);
      // A bot check counts for one request only
      setCaptchaToken(null);
      turnstileRef.current?.reset();
    }
  };

  const hasPassedBotCheck = () => {
    if (!isTurnstileEnabled || captchaToken) return true;
    setError(
      fi
        ? 'Odota, että bottitarkistus valmistuu, ja yritä uudelleen.'
        : 'Please wait for the bot verification check to finish, then try again.'
    );
    return false;
  };

  const switchMode = (next: AuthPanelMode) => {
    // The same mode keeps its bot check, which would not run again
    if (next === mode) return;
    setMode(next);
    setError(null);
    setNotice(null);
    setUnconfirmedEmail(null);
    setCaptchaToken(null);
  };

  const handleResendVerification = async (targetEmail: string) => {
    if (!targetEmail || resendCooldown > 0 || busy) return;
    setError(null);
    setNotice(null);
    if (!hasPassedBotCheck()) return;
    await send(async () => {
      const res = await resendVerificationEmail(targetEmail, captchaToken ?? undefined);
      if (!res.ok) {
        setError(
          res.rateLimited
            ? fi
              ? 'Vahvistusviesti lähetettiin juuri — odota minuutti ennen uutta lähetystä.'
              : 'Verification email was sent recently — please wait a minute before resending.'
            : describeAuthError(res.error, lang)
        );
        return;
      }
      setResendCooldown(60);
      setNotice(
        fi
          ? `Uusi vahvistuslinkki lähetetty osoitteeseen ${targetEmail}.`
          : `A new verification link was sent to ${targetEmail}.`
      );
    });
  };

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setUnconfirmedEmail(null);

    if (!isSupabaseConfigured) {
      setError(
        fi
          ? 'Kirjautumispalvelu ei ole juuri nyt käytettävissä.'
          : 'Authentication service is currently unavailable.'
      );
      return;
    }

    if (mode === 'recovery') {
      if (password.length < 8) {
        setError(
          fi
            ? 'Uuden salasanan tulee olla vähintään 8 merkkiä.'
            : 'New password must be at least 8 characters.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(fi ? 'Salasanat eivät täsmää.' : 'Passwords do not match.');
        return;
      }
      await send(async () => {
        const res = await updateUserPassword(password);
        if (!res.ok) {
          setError(describeAuthError(res.error, lang));
          return;
        }
        setPassword('');
        setConfirmPassword('');
        setNotice(
          fi ? 'Salasana päivitetty! Olet kirjautuneena.' : 'Password updated! You are signed in.'
        );
        onPasswordUpdated?.();
      });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(fi ? 'Tarkista sähköpostiosoite.' : 'Enter a valid email address.');
      return;
    }

    if (mode === 'forgot') {
      if (!hasPassedBotCheck()) return;
      await send(async () => {
        const res = await sendPasswordResetEmail(cleanEmail, captchaToken ?? undefined);
        if (!res.ok) {
          setError(describeAuthError(res.error, lang));
          return;
        }
        setResendCooldown(60);
        setNotice(
          fi
            ? `Jos osoitteella ${cleanEmail} on tili, salasanan palautuslinkki on lähetetty sähköpostiisi.`
            : `If an account exists for ${cleanEmail}, a password reset link has been sent to your inbox.`
        );
      });
      return;
    }

    if (mode === 'signup') {
      if (!isValidHandle(handle.trim())) {
        setError(HANDLE_RULE[lang]);
        return;
      }
      if (password.length < 8) {
        setError(
          fi
            ? 'Salasanan tulee olla vähintään 8 merkkiä.'
            : 'Password must be at least 8 characters.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(fi ? 'Salasanat eivät täsmää.' : 'Passwords do not match.');
        return;
      }
    } else if (password.length < 6) {
      setError(
        fi ? 'Syötä salasanasi (vähintään 6 merkkiä).' : 'Enter your password (at least 6 characters).'
      );
      return;
    }

    if (!hasPassedBotCheck()) return;
    await send(async () => {
      const res = await signInOrSignUpWithPassword({
        mode: mode === 'signup' ? 'signup' : 'signin',
        email: cleanEmail,
        password,
        handle: mode === 'signup' ? handle.trim() : undefined,
        captchaToken: captchaToken ?? undefined,
      });

      if (!res.ok) {
        if (res.emailNotConfirmed) {
          setUnconfirmedEmail(cleanEmail);
          setError(
            fi
              ? 'Sähköpostiasi ei ole vielä vahvistettu. Avaa sähköpostiisi lähetetty vahvistuslinkki ennen kirjautumista.'
              : 'Your email is not verified yet. Open the verification link sent to your inbox before signing in.'
          );
        } else if (res.alreadyRegistered) {
          setError(
            fi
              ? 'Tällä sähköpostiosoitteella on jo tili. Kirjaudu sisään tai palauta salasana.'
              : 'An account with this email already exists. Sign in or reset your password.'
          );
        } else {
          setError(describeAuthError(res.error, lang));
        }
        return;
      }

      if (res.needsEmailConfirm) {
        setPendingVerifyEmail(cleanEmail);
        setPassword('');
        setConfirmPassword('');
        setResendCooldown(60);
        setMode('verify_sent');
        return;
      }

      setPassword('');
      setConfirmPassword('');
      setNotice(fi ? 'Kirjautuminen onnistui. Ladataan tietojasi…' : 'Signed in. Loading your data…');
      onAuthenticated?.();
    });
  };

  // Dedicated "Check Your Inbox" Email Verification Screen
  if (mode === 'verify_sent') {
    const target = verifyEmail || pendingVerifyEmail || email.trim();
    return (
      <div className="space-y-3.5">
        <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2.5 text-center">
          <div className="mx-auto w-11 h-11 rounded-full bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)]/30 flex items-center justify-center text-[var(--accent-text)]">
            <EnvelopeSimple size={22} weight="duotone" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? 'Vahvista sähköpostiosoitteesi' : 'Verify your email address'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {fi ? (
                <>
                  Lähetimme vahvistuslinkin osoitteeseen{' '}
                  <strong className="text-[var(--text-primary)]">{target}</strong>. Avaa linkki
                  aktivoidaksesi tilisi ja aloittaaksesi hintojen ilmoittamisen.
                </>
              ) : (
                <>
                  We sent a verification link to{' '}
                  <strong className="text-[var(--text-primary)]">{target}</strong>. Open the link
                  in your inbox to activate your account and start reporting prices.
                </>
              )}
            </p>
            <p className="text-[12px] text-[var(--text-muted)]">
              {fi
                ? 'Tarkista myös roskapostikansio, jos viesti ei näy minuutissa.'
                : 'Check your spam folder if the email does not arrive within a minute.'}
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-xs text-[var(--signal-danger)]">
            <WarningCircle size={15} weight="duotone" className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--signal-best-bg)] border border-[var(--signal-best)]/30 text-xs text-[var(--signal-best)]">
            <CheckCircle size={15} weight="duotone" className="shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        <div className="space-y-2">
          {isTurnstileEnabled && (
            <TurnstileWidget
              ref={turnstileRef}
              action="resend"
              lang={lang}
              onToken={setCaptchaToken}
            />
          )}
          <button
            type="button"
            disabled={busy || resendCooldown > 0 || (isTurnstileEnabled && !captchaToken)}
            onClick={() => void handleResendVerification(target)}
            className="w-full h-10 px-4 rounded-lg text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] transition-colors cursor-pointer disabled:opacity-50"
          >
            {resendCooldown > 0
              ? fi
                ? `Lähetä vahvistus uudelleen (${resendCooldown} s)`
                : `Resend verification email (${resendCooldown}s)`
              : fi
              ? 'Lähetä vahvistuslinkki uudelleen'
              : 'Resend verification email'}
          </button>

          {!verifyEmail && (
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="w-full h-9 px-3 rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            >
              {fi ? 'Takaisin kirjautumiseen' : 'Back to sign in'}
            </button>
          )}
        </div>
      </div>
    );
  }

  // Dedicated Set New Password View (after clicking reset link in email)
  if (mode === 'recovery') {
    return (
      <form onSubmit={(e) => void handleSubmitAuth(e)} className="space-y-3">
        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <Key size={15} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
          <span>
            {fi
              ? 'Valitse uusi vähintään 8 merkin salasana tilillesi.'
              : 'Choose a new password of at least 8 characters for your account.'}
          </span>
        </div>

        <div>
          <label
            htmlFor="auth-new-password"
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
          >
            {fi ? 'Uusi salasana' : 'New password'}
          </label>
          <input
            id="auth-new-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={8}
            placeholder={fi ? 'Vähintään 8 merkkiä' : 'At least 8 characters'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 text-sm placeholder:text-[var(--text-muted)]"
          />
        </div>

        <div>
          <label
            htmlFor="auth-confirm-new-password"
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
          >
            {fi ? 'Vahvista uusi salasana' : 'Confirm new password'}
          </label>
          <input
            id="auth-confirm-new-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={8}
            placeholder={fi ? 'Toista salasana' : 'Repeat password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 text-sm placeholder:text-[var(--text-muted)]"
          />
        </div>

        {error && (
          <div className="px-3 py-2 rounded-lg bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-xs text-[var(--signal-danger)]">
            {error}
          </div>
        )}
        {notice && (
          <div className="px-3 py-2 rounded-lg bg-[var(--signal-best-bg)] border border-[var(--signal-best)]/30 text-xs text-[var(--signal-best)]">
            {notice}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full h-10 px-4 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors cursor-pointer disabled:opacity-50"
        >
          {busy
            ? fi
              ? 'Tallennetaan...'
              : 'Saving...'
            : fi
            ? 'Päivitä salasana'
            : 'Update password'}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmitAuth(e)} className="space-y-3">
      {mode === 'forgot' ? (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeft size={13} weight="bold" />
            <span>{fi ? 'Takaisin kirjautumiseen' : 'Back to sign in'}</span>
          </button>
          <span className="text-[12px] font-medium text-[var(--text-muted)]">
            {fi ? 'Salasanan palautus' : 'Password reset'}
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            aria-pressed={mode === 'signin'}
            className={`h-8 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'signin' ? SEG_ACTIVE : SEG_IDLE
            }`}
          >
            {fi ? 'Kirjaudu' : 'Sign in'}
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            aria-pressed={mode === 'signup'}
            className={`h-8 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'signup' ? SEG_ACTIVE : SEG_IDLE
            }`}
          >
            {fi ? 'Luo tili' : 'Create account'}
          </button>
        </div>
      )}

      <div>
        <label
          htmlFor="auth-email"
          className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
        >
          {fi ? 'Sähköposti' : 'Email'}
        </label>
        <input
          id="auth-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder={fi ? 'nimi@esimerkki.fi' : 'name@example.com'}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 text-sm placeholder:text-[var(--text-muted)]"
        />
      </div>

      {mode === 'signup' && (
        <div>
          <label
            htmlFor="auth-handle"
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
          >
            {fi ? 'Nimimerkki (näkyy viikkolistalla)' : 'Driver handle (shown on the weekly board)'}
          </label>
          <input
            id="auth-handle"
            name="handle"
            type="text"
            autoComplete="nickname"
            required
            maxLength={HANDLE_MAX_LENGTH}
            aria-describedby="auth-handle-hint"
            placeholder={fi ? 'esim. Mikko_E90' : 'e.g. Mikko_E90'}
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 text-sm placeholder:text-[var(--text-muted)]"
          />
          <p id="auth-handle-hint" className="text-[12px] text-[var(--text-muted)] mt-1 leading-snug">
            {HANDLE_RULE[lang]}{' '}
            {fi
              ? 'Jos nimi on varattu, sen perään lisätään numero.'
              : 'If the name is taken, a number is added to it.'}
          </p>
        </div>
      )}

      {mode !== 'forgot' && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              {fi ? 'Salasana' : 'Password'}
            </label>
            {mode === 'signin' && (
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-[12px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                {fi ? 'Unohditko salasanan?' : 'Forgot password?'}
              </button>
            )}
          </div>
          <div className="relative">
            <input
              id="auth-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              required
              minLength={mode === 'signup' ? 8 : 6}
              placeholder={
                mode === 'signup'
                  ? fi
                    ? 'Vähintään 8 merkkiä'
                    : 'At least 8 characters'
                  : fi
                  ? 'Salasanasi'
                  : 'Your password'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`w-full pl-3 ${nativePasswordReveal ? 'pr-3' : 'pr-10'} h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 text-sm placeholder:text-[var(--text-muted)]`}
            />
            {!nativePasswordReveal && (
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword
                    ? fi
                      ? 'Piilota salasana'
                      : 'Hide password'
                    : fi
                    ? 'Näytä salasana'
                    : 'Show password'
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showPassword ? <EyeSlash size={15} /> : <Eye size={15} />}
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'signup' && (
        <div>
          <label
            htmlFor="auth-confirm-password"
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
          >
            {fi ? 'Vahvista salasana' : 'Confirm password'}
          </label>
          <input
            id="auth-confirm-password"
            name="confirmPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={8}
            placeholder={fi ? 'Toista salasana' : 'Repeat password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 text-sm placeholder:text-[var(--text-muted)]"
          />
        </div>
      )}

      {mode === 'signup' && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)] leading-snug">
          <ShieldCheck
            size={15}
            weight="duotone"
            className="text-[var(--signal-best)] shrink-0 mt-0.5"
          />
          <span>
            {fi
              ? 'Lähetämme sähköpostiisi vahvistuslinkin trollitilien estämiseksi. Vahvistetulla tilillä voit ilmoittaa hintoja ja kerätä XP:tä.'
              : 'We send a verification email to block fake troll accounts. Once verified, you can report pump prices and earn XP.'}
          </span>
        </div>
      )}

      {error && (
        <div className="space-y-2 px-3 py-2.5 rounded-lg bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-xs text-[var(--signal-danger)]">
          <div>{error}</div>
          {unconfirmedEmail && (
            <button
              type="button"
              disabled={busy || resendCooldown > 0}
              onClick={() => void handleResendVerification(unconfirmedEmail)}
              className="inline-flex items-center gap-1 text-[12px] font-bold underline hover:opacity-80 cursor-pointer disabled:opacity-50"
            >
              <EnvelopeSimple size={13} weight="bold" />
              <span>
                {resendCooldown > 0
                  ? fi
                    ? `Lähetä uudelleen (${resendCooldown} s)`
                    : `Resend email (${resendCooldown}s)`
                  : fi
                  ? 'Lähetä vahvistuslinkki uudelleen'
                  : 'Resend verification email'}
              </span>
            </button>
          )}
        </div>
      )}

      {notice && (
        <div className="px-3 py-2 rounded-lg bg-[var(--signal-best-bg)] border border-[var(--signal-best)]/30 text-xs text-[var(--signal-best)]">
          {notice}
        </div>
      )}

      {isTurnstileEnabled && (
        <TurnstileWidget
          ref={turnstileRef}
          action={mode === 'signup' ? 'signup' : mode === 'forgot' ? 'forgot' : 'signin'}
          lang={lang}
          onToken={setCaptchaToken}
        />
      )}

      <div className="pt-0.5">
        <button
          type="submit"
          disabled={busy || (isTurnstileEnabled && !captchaToken)}
          className="w-full h-10 px-4 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors cursor-pointer disabled:opacity-50"
        >
          {busy
            ? fi
              ? 'Odota...'
              : 'Please wait...'
            : mode === 'forgot'
            ? fi
              ? 'Lähetä palautuslinkki'
              : 'Send reset link'
            : mode === 'signup'
            ? fi
              ? 'Luo tili ja lähetä vahvistus'
              : 'Create account & send verification'
            : fi
            ? 'Kirjaudu sisään'
            : 'Sign in'}
        </button>
      </div>
    </form>
  );
};
