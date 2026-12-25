import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ShieldCheck, WarningCircle } from '@phosphor-icons/react';
import { withTimeout } from '../engine/withTimeout';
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

const LOAD_LIMIT_MS = 12_000;

let loading: Promise<TurnstileApi> | null = null;

/** Rejects when a blocker stops the script or it never answers. The next call then tries again. */
function loadTurnstileApi(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;

  const script = document.createElement('script');
  script.src = TURNSTILE_SCRIPT_SRC;
  script.async = true;
  const loaded = new Promise<TurnstileApi>((resolve, reject) => {
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile did not start'));
    script.onerror = () => reject(new Error('Turnstile could not be loaded'));
  });
  document.head.appendChild(script);

  loading = withTimeout(loaded, LOAD_LIMIT_MS).catch((error: unknown) => {
    script.remove();
    loading = null;
    throw error;
  });
  return loading;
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
  function TurnstileWidget({ action, lang, onToken }, ref) {
    const fi = lang === 'fi';
    const containerRef = useRef<HTMLDivElement | null>(null);
    const widgetIdRef = useRef<string | null>(null);
    const onTokenRef = useRef(onToken);
    const [status, setStatus] = useState<'loading' | 'ready' | 'blocked' | 'failed'>('loading');
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
      onTokenRef.current = onToken;
    }, [onToken]);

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
            // Turnstile tries again by itself; a token that comes later clears the message
            'error-callback': () => {
              if (!cancelled) {
                setStatus('failed');
                onTokenRef.current(null);
              }
            },
          });
          widgetIdRef.current = id;
          setStatus('ready');
        })
        .catch(() => {
          if (!cancelled) setStatus('blocked');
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
    }, [action, lang, attempt]);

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
        {(status === 'blocked' || status === 'failed') && (
          <div
            role="alert"
            className="flex items-start gap-1.5 px-2.5 py-2 rounded-lg bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-[11px] text-[var(--signal-danger)]"
          >
            <WarningCircle size={14} weight="duotone" className="shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>
                {status === 'blocked'
                  ? fi
                    ? 'Bottitarkistusta ei voitu ladata. Tarkista yhteytesi ja salli mainosten- tai seurannanestossasi osoite challenges.cloudflare.com.'
                    : 'The bot check could not be loaded. Check your connection and allow challenges.cloudflare.com in your ad or tracker blocker.'
                  : fi
                  ? 'Bottitarkistus ei onnistunut. Yksityisyyssuoja voi estää sen: salli sivustolle WebGL- ja canvas-tiedot tai käytä toista selainta.'
                  : 'The bot check did not work. Privacy protection can block it: allow WebGL and canvas data for this site or use another browser.'}
              </p>
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="font-bold underline cursor-pointer"
              >
                {fi ? 'Yritä uudelleen' : 'Try again'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);
