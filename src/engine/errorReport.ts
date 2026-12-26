/** Silent phone crash reporter filters & trail keeper (ported from DigiKaveri engine).
 *  Filters out browser extensions (AdGuard, Tampermonkey), network blips, and ResizeObserver noise. */

export const MAX_REPORTS_PER_SESSION = 8;
export const TRAIL_MAX_ENTRIES = 12;

const NOISE_PATTERNS: readonly RegExp[] = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /Non-Error promise rejection/i,
  /AbortError|The operation was aborted|The user aborted a request/i,
  /Failed to fetch$|NetworkError|Load failed|network error|Network request failed/i,
  /chrome-extension|moz-extension|safari-extension/i,
  /dynamically imported module|Importing a module script failed/i,
  /^undefined$/,
];

const ADDON_FRAME = /\.user\.js\b|(?:chrome|moz|safari(?:-web)?)-extension:\/\//i;
const ENGINE_BUG =
  /is not a function|Cannot read propert|can't access property|is (?:undefined|null|not defined)\b|undefined is not an object|null is not an object|has no properties|Maximum call stack/i;
const SCHEMA_CODES = new Set(['42703', '42P01', '42883', 'PGRST200', 'PGRST202', 'PGRST204', 'PGRST205']);

export function shouldReportError(input: {
  message?: unknown;
  filename?: string;
  origin?: string;
  stack?: string;
}): boolean {
  const text = String(input.message ?? '').trim();
  if (!text) return false;
  if (NOISE_PATTERNS.some((re) => re.test(text))) return false;
  if (input.filename && input.origin && !String(input.filename).startsWith(input.origin)) return false;
  if (ADDON_FRAME.test(String(input.stack ?? ''))) return false;
  return true;
}

export function isLikelyCodeBug(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    const msg = String(err ?? '');
    return ENGINE_BUG.test(msg) && shouldReportError({ message: msg });
  }
  const e = err as { name?: string; message?: string; stack?: string };
  const msg = String(e.message ?? '');
  return (
    (/^(TypeError|ReferenceError|RangeError|SyntaxError)$/.test(e.name ?? '') || ENGINE_BUG.test(msg)) &&
    shouldReportError({ message: msg, stack: e.stack })
  );
}

export function isServerBug(status: number, code?: string | null): boolean {
  return (status >= 500 && status !== 502 && status !== 503 && status !== 504) || SCHEMA_CODES.has(String(code ?? ''));
}

export function sanitizeUrlPath(url: string): string {
  try {
    return new URL(String(url), 'https://bensatutka.fi').pathname
      .replace(/\/[0-9a-f-]{8,}(?=\/|$)/gi, '/:id')
      .slice(0, 80);
  } catch {
    return '?';
  }
}

export function makeSessionErrorKey(message: string, stack = ''): string {
  const head = String(message).split('\n')[0] ?? '';
  const frames = String(stack).split('\n').slice(0, 2).join('|');
  return `${head}|${frames}`.slice(0, 300);
}

export type TrailEntry = [ms: number, kind: 'page' | 'click' | 'net', detail: string];

export function createBreadcrumbTrail(max = TRAIL_MAX_ENTRIES, now = () => Math.round(performance.now())) {
  const items: TrailEntry[] = [];
  return {
    add(kind: 'page' | 'click' | 'net', detail: string) {
      items.push([now(), kind, String(detail || '').slice(0, 120)]);
      if (items.length > max) items.shift();
    },
    snapshot(): TrailEntry[] {
      return items.slice();
    },
  };
}
