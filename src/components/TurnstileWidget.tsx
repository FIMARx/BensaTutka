import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ShieldCheck, WarningCircle } from '@phosphor-icons/react';
import type { Language } from '../i18n/translations';

export const TURNSTILE_SITE_KEY =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() ?? '';

export const isTurnstileEnabled = Boolean(TURNSTILE_SITE_KEY);

export type TurnstileAction = 'signup' | 'signin' | 'forgot' | 'resend';

export interface TurnstileWidgetHandle {
  reset: () => void;
}

interface TurnstileWidgetProps {
  action: TurnstileAction;
  lang: Language;
  onToken: (token: string | null) => void;
  onError?: (code?: string) => void;
}

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: 'light' | 'dark' | 'auto';
      language?: string;
      size?: 'normal' | 'flexible' | 'compact';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'timeout-callback'?: () => void;
      'error-callback'?: (errorCode?: string) => void;
    }
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstileScriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstileApi(): Promise<TurnstileApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Turnstile requires a browser environment'));
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src^="${TURNSTILE_SCRIPT_SRC}"]`
    );

    const handleReady = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        turnstileScriptPromise = null;
        reject(new Error('Cloudflare Turnstile loaded without window.turnstile'));
      }
    };

    const handleFail = () => {
      turnstileScriptPromise = null;
      reject(new Error('Failed to load Cloudflare Turnstile'));
    };

    if (existing) {
      existing.addEventListener('load', handleReady, { once: true });
      existing.addEventListener('error', handleFail, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', handleReady, { once: true });
    script.addEventListener('error', handleFail, { once: true });
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

function resolveTurnstileTheme(): 'light' | 'dark' | 'auto' {
  if (typeof document === 'undefined') return 'auto';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content;
  if (meta === 'light' || meta === 'dark') return meta;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'auto';
}

export const TurnstileWidget = forwardRef<TurnstileWidgetHandle, TurnstileWidgetProps>(
  function TurnstileWidget({ action, lang, onToken, onError }, ref) {
    const fi = lang === 'fi';
    const containerRef = useRef<HTMLDivElement | null>(null);
    const widgetIdRef = useRef<string | null>(null);
    const onTokenRef = useRef(onToken);
    const onErrorRef = useRef(onError);
    const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

    useEffect(() => {
      onTokenRef.current = onToken;
    }, [onToken]);

    useEffect(() => {
      onErrorRef.current = onError;
    }, [onError]);

    useImperativeHandle(
      ref,
      () => ({
        reset: () => {
          onTokenRef.current(null);
          if (widgetIdRef.current && window.turnstile) {
            try {
              window.turnstile.reset(widgetIdRef.current);
            } catch {
              // ignore stale widget handle
            }
          }
        },
      }),
      []
    );

    useEffect(() => {
      if (!isTurnstileEnabled) return;
      let cancelled = false;
      setStatus('loading');
      onTokenRef.current(null);

      void loadTurnstileApi()
        .then((api) => {
          if (cancelled || !containerRef.current) return;
          containerRef.current.innerHTML = '';
          const id = api.render(containerRef.current, {
            sitekey: TURNSTILE_SITE_KEY,
            action,
            theme: resolveTurnstileTheme(),
            language: lang,
            size: 'flexible',
            callback: (token: string) => {
              if (!cancelled) {
                setStatus('ready');
                onTokenRef.current(token);
              }
            },
            'expired-callback': () => {
              if (!cancelled) {
                onTokenRef.current(null);
              }
            },
            'timeout-callback': () => {
              if (!cancelled) {
                onTokenRef.current(null);
              }
            },
            'error-callback': (code?: string) => {
              if (!cancelled) {
                onTokenRef.current(null);
                onErrorRef.current?.(code);
              }
            },
          });
          widgetIdRef.current = id;
          setStatus('ready');
        })
        .catch(() => {
          if (!cancelled) {
            setStatus('failed');
            onTokenRef.current(null);
            onErrorRef.current?.('script_load_failed');
          }
        });

      return () => {
        cancelled = true;
        if (widgetIdRef.current && window.turnstile) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore unmount cleanup errors
          }
          widgetIdRef.current = null;
        }
      };
    }, [action, lang]);

    if (!isTurnstileEnabled) return null;

    return (
      <div className="space-y-1.5">
        <div ref={containerRef} className="min-h-[65px] w-full" />
        {status === 'loading' && (
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <ShieldCheck size={13} weight="duotone" className="text-[var(--signal-best)]" />
            <span>
              {fi ? 'Ladataan Cloudflare-bottisuojaa...' : 'Loading Cloudflare bot protection...'}
            </span>
          </div>
        )}
        {status === 'failed' && (
          <div className="flex items-start gap-1.5 px-2.5 py-2 rounded-lg bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-[11px] text-[var(--signal-danger)]">
            <WarningCircle size={14} weight="duotone" className="shrink-0 mt-0.5" />
            <span>
              {fi
                ? 'Bottitarkistuksen lataus estettiin. Salli challenges.cloudflare.com ja lataa sivu uudelleen.'
                : 'Bot check could not load. Allow challenges.cloudflare.com (ad-blocker) and reload.'}
            </span>
          </div>
        )}
      </div>
    );
  }
);
