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
  onAuthenticated?: () => void;
  onPasswordUpdated?: () => void;
}

const SEG_ACTIVE =
  'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]';
const SEG_IDLE =
  'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]';

function localizeAuthError(raw: string | undefined, fi: boolean): string {
  if (!raw) return fi ? 'Toiminto epäonnistui. Yritä uudelleen.' : 'Authentication failed. Please try again.';
  if (/invalid login credentials/i.test(raw)) {
    return fi ? 'Virheellinen sähköposti tai salasana.' : 'Incorrect email or password.';
  }
  if (/user already registered|already exists/i.test(raw)) {
    return fi
      ? 'Tällä sähköpostilla on jo tili. Kirjaudu sisään tai palauta salasana.'
      : 'An account with this email already exists. Sign in or reset your password.';
  }
  if (/password should be at least/i.test(raw)) {
    return fi ? 'Salasanan tulee olla vähintään 6 merkkiä.' : 'Password must be at least 6 characters.';
  }
  if (/valid email|unable to validate email/i.test(raw)) {
    return fi ? 'Tarkista sähköpostiosoitteen muoto.' : 'Please enter a valid email address.';
  }
  if (/rate limit|too many|security purposes/i.test(raw)) {
    return fi
      ? 'Liian monta pyyntöä hetkessä — odota minuutti ja yritä uudelleen.'
      : 'Too many requests — please wait a minute and try again.';
  }
  if (/captcha|turnstile/i.test(raw)) {
    return fi
      ? 'Bottitarkistus epäonnistui tai vanheni — kokeile uudelleen.'
      : 'Bot verification failed or expired — please try again.';
  }
  return raw;
}

export const AuthFormPanel: React.FC<AuthFormPanelProps> = ({
  lang,
  initialMode = 'signin',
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileWidgetHandle | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setNotice(null);
    setCaptchaToken(null);
  }, [initialMode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const resetCaptcha = () => {
    setCaptchaToken(null);
    turnstileRef.current?.reset();
  };

  const switchMode = (next: AuthPanelMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setUnconfirmedEmail(null);
    setCaptchaToken(null);
  };

  const handleResendVerification = async (targetEmail: string) => {
    if (!targetEmail || resendCooldown > 0 || busy) return;
    if (isTurnstileEnabled && !captchaToken) {
      setError(
        fi
          ? 'Odota, että bottitarkistus valmistuu, ja yritä uudelleen.'
          : 'Please wait for the bot verification check to finish, then try again.'
      );
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await resendVerificationEmail(targetEmail, captchaToken ?? undefined);
      if (!res.ok) {
        setError(
          res.rateLimited
            ? fi
              ? 'Vahvistusviesti lähetettiin juuri — odota minuutti ennen uutta lähetystä.'
              : 'Verification email was sent recently — please wait a minute before resending.'
            : localizeAuthError(res.error, fi)
        );
      } else {
        setResendCooldown(60);
        setNotice(
          fi
            ? `Uusi vahvistuslinkki lähetetty osoitteeseen ${targetEmail}.`
            : `A new verification link was sent to ${targetEmail}.`
        );
      }
    } finally {
      setBusy(false);
      if (isTurnstileEnabled) resetCaptcha();
    }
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
      setBusy(true);
      try {
        const res = await updateUserPassword(password);
        if (!res.ok) {
          setError(localizeAuthError(res.error, fi));
        } else {
          setPassword('');
          setConfirmPassword('');
          setNotice(
            fi ? 'Salasana päivitetty! Olet kirjautuneena.' : 'Password updated! You are signed in.'
          );
          onPasswordUpdated?.();
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(fi ? 'Syötä kelvollinen sähköpostiosoite.' : 'Enter a valid email address.');
      return;
    }

    if (mode === 'forgot') {
      if (isTurnstileEnabled && !captchaToken) {
        setError(
          fi
            ? 'Odota, että bottitarkistus valmistuu, ja yritä uudelleen.'
            : 'Please wait for the bot verification check to finish, then try again.'
        );
        return;
      }
      setBusy(true);
      try {
        const res = await sendPasswordResetEmail(cleanEmail, captchaToken ?? undefined);
        if (!res.ok) {
          setError(localizeAuthError(res.error, fi));
        } else {
          setResendCooldown(60);
          setNotice(
            fi
              ? `Jos osoitteella ${cleanEmail} on tili, salasanan palautuslinkki on lähetetty sähköpostiisi.`
              : `If an account exists for ${cleanEmail}, a password reset link has been sent to your inbox.`
          );
        }
      } finally {
        setBusy(false);
        if (isTurnstileEnabled) resetCaptcha();
      }
      return;
    }

    if (mode === 'signup') {
      const cleanHandle = handle.trim();
      if (cleanHandle && !/^[a-zA-Z0-9_-]{2,24}$/.test(cleanHandle)) {
        setError(
          fi
            ? 'Nimimerkissä voi olla 2–24 kirjainta, numeroa, _ tai -.'
            : 'Driver handle must be 2–24 letters, numbers, _ or -.'
        );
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

    if (isTurnstileEnabled && !captchaToken) {
      setError(
        fi
          ? 'Odota, että bottitarkistus valmistuu, ja yritä uudelleen.'
          : 'Please wait for the bot verification check to finish, then try again.'
      );
      return;
    }

    setBusy(true);
    try {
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
          setError(localizeAuthError(res.error, fi));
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

      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setHandle('');
      onAuthenticated?.();
    } finally {
      setBusy(false);
      if (isTurnstileEnabled) resetCaptcha();
    }
  };

  // Dedicated "Check Your Inbox" Email Verification Screen
  if (mode === 'verify_sent') {
    const target = pendingVerifyEmail || email.trim();
    return (
      <div className="space-y-3.5">
        <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2.5 text-center">
          <div className="mx-auto w-11 h-11 rounded-full bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)]/30 flex items-center justify-center text-[var(--accent-primary)]">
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
            <p className="text-[11px] text-[var(--text-muted)]">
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

          <button
            type="button"
            onClick={() => switchMode('signin')}
            className="w-full h-9 px-3 rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
          >
            {fi ? 'Takaisin kirjautumiseen' : 'Back to sign in'}
          </button>
        </div>
      </div>
    );
  }

  // Dedicated Set New Password View (after clicking reset link in email)
  if (mode === 'recovery') {
    return (
      <form onSubmit={(e) => void handleSubmitAuth(e)} className="space-y-3">
        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <Key size={15} weight="duotone" className="text-[var(--accent-primary)] shrink-0" />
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
            className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none text-sm placeholder:text-[var(--text-muted)]"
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
            className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none text-sm placeholder:text-[var(--text-muted)]"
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
          <span className="text-[11px] font-medium text-[var(--text-muted)]">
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
          className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none text-sm placeholder:text-[var(--text-muted)]"
        />
      </div>

      {mode === 'signup' && (
        <div>
          <label
            htmlFor="auth-handle"
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
          >
            {fi ? 'Nimimerkki (näkyy muille kuskeille)' : 'Driver handle (shown on reports)'}
          </label>
          <input
            id="auth-handle"
            name="handle"
            type="text"
            autoComplete="username"
            maxLength={24}
            placeholder={fi ? 'esim. Mikko_E90' : 'e.g. Mikko_E90'}
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none text-sm placeholder:text-[var(--text-muted)]"
          />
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
                className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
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
              className="w-full pl-3 pr-10 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none text-sm placeholder:text-[var(--text-muted)]"
            />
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
            className="w-full px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none text-sm placeholder:text-[var(--text-muted)]"
          />
        </div>
      )}

      {mode === 'signup' && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] leading-snug">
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
              className="inline-flex items-center gap-1 text-[11px] font-bold underline hover:opacity-80 cursor-pointer disabled:opacity-50"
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
