const REPO_ISSUES_URL = 'https://github.com/FIMARx/BensaTutka/issues/new';

export interface BugReportContext {
  lang: 'fi' | 'en';
  theme?: string;
  locationMode?: string;
  stationCount?: number;
  signedIn?: boolean;
}

/** Builds a short, non-personal diagnostics block (no email, handle, or coordinates). */
export function buildDiagnostics(ctx: BugReportContext): string {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const win = typeof window !== 'undefined' ? window : undefined;
  const lines = [
    `App build: ${__APP_COMMIT__} (${__APP_BUILD_DATE__})`,
    `Page: ${win ? win.location.pathname + win.location.hash : '-'}`,
    `Language: ${ctx.lang}`,
    ctx.theme ? `Theme: ${ctx.theme}` : null,
    ctx.locationMode ? `Location mode: ${ctx.locationMode}` : null,
    typeof ctx.stationCount === 'number' ? `Stations loaded: ${ctx.stationCount}` : null,
    `Signed in: ${ctx.signedIn ? 'yes' : 'no'}`,
    nav ? `Browser: ${nav.userAgent}` : null,
    win ? `Viewport: ${win.innerWidth}x${win.innerHeight} @${win.devicePixelRatio}x` : null,
    nav && 'onLine' in nav ? `Online: ${nav.onLine}` : null,
  ].filter((line): line is string => Boolean(line));
  return lines.join('\n');
}

export function buildBugReportUrl(
  ctx: BugReportContext,
  template: 'bug_report.yml' | 'wrong_price.yml' | 'missing_station.yml' = 'bug_report.yml'
): string {
  const params = new URLSearchParams({
    template,
    diagnostics: buildDiagnostics(ctx),
  });
  return `${REPO_ISSUES_URL}?${params.toString()}`;
}
