import {
  MAX_REPORTS_PER_SESSION,
  createBreadcrumbTrail,
  makeSessionErrorKey,
  shouldReportError,
} from '../engine/errorReport';
import { supabase } from './supabaseClient';

let initialized = false;

/** Lazy-loaded silent phone crash reporter. Only reports for signed-in sessions,
 *  rate-limited and filtered against AdGuard/extension noise, with anonymized breadcrumbs. */
export function initErrorReporting(): void {
  if (initialized || typeof window === 'undefined' || !supabase) return;
  initialized = true;

  const sent = new Set<string>();
  const trail = createBreadcrumbTrail();
  trail.add('page', window.location.pathname);

  // Track anonymized clicks (tag + aria-label/role only, never user-typed input)
  window.addEventListener(
    'click',
    (e) => {
      const target = (e.target as HTMLElement | null)?.closest?.('button, a, [role="tab"]');
      if (!target) return;
      const tag = target.tagName.toLowerCase();
      const role = target.getAttribute('role') || '';
      const aria = target.getAttribute('aria-label') || '';
      trail.add('click', `${tag}${role ? `[${role}]` : ''}${aria ? `:${aria.slice(0, 40)}` : ''}`);
    },
    { capture: true, passive: true }
  );

  window.addEventListener('popstate', () => {
    trail.add('page', window.location.pathname);
  });

  const send = async (payload: { message: string; stack?: string; filename?: string; source: string }) => {
    if (!supabase || sent.size >= MAX_REPORTS_PER_SESSION) return;
    if (
      !shouldReportError({
        message: payload.message,
        filename: payload.filename,
        origin: window.location.origin,
        stack: payload.stack,
      })
    ) {
      return;
    }
    const key = makeSessionErrorKey(payload.message, payload.stack);
    if (sent.has(key)) return;
    sent.add(key);

    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      await supabase.rpc('report_client_error', {
        p_message: payload.message.slice(0, 300),
        p_stack: (payload.stack ?? '').slice(0, 2000),
        p_source: payload.source,
        p_route: window.location.pathname.slice(0, 120),
        p_ua: navigator.userAgent.slice(0, 200),
        p_app_version: 'web',
        p_context: {
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          online: navigator.onLine,
          trail: trail.snapshot(),
        },
      });
    } catch {
      // Never throw from the error reporter itself
    }
  };

  window.addEventListener('error', (event) => {
    void send({
      message: event.message || String(event.error?.message ?? 'Error'),
      stack: event.error?.stack ?? '',
      filename: event.filename ?? '',
      source: 'window.error',
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const message =
      reason && typeof reason === 'object' && 'message' in reason
        ? String((reason as { message: unknown }).message)
        : String(reason ?? '');
    const stack =
      reason && typeof reason === 'object' && 'stack' in reason
        ? String((reason as { stack: unknown }).stack)
        : '';
    void send({
      message,
      stack,
      source: 'unhandledrejection',
    });
  });
}
