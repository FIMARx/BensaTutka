import { describe, expect, it } from 'vitest';
import {
  createBreadcrumbTrail,
  isLikelyCodeBug,
  isServerBug,
  makeSessionErrorKey,
  sanitizeUrlPath,
  shouldReportError,
} from './errorReport';

describe('Silent crash reporter filters (DigiKaveri engine port)', () => {
  it('filters out browser extension noise, ResizeObserver, and dropped connections', () => {
    expect(shouldReportError({ message: 'ResizeObserver loop completed with undelivered notifications' })).toBe(false);
    expect(shouldReportError({ message: 'Failed to fetch' })).toBe(false);
    expect(shouldReportError({ message: 'Script error.' })).toBe(false);
    expect(
      shouldReportError({
        message: 'Cannot read properties of null',
        stack: 'at handler (chrome-extension://abcd/content.js:12:4)',
      })
    ).toBe(false);
    expect(
      shouldReportError({
        message: 'TypeError: x is not a function',
        filename: 'https://bensatutka.fi/assets/index.js',
        origin: 'https://bensatutka.fi',
      })
    ).toBe(true);
  });

  it('detects genuine JS bugs and schema/5xx server bugs while ignoring 502-504 gateway restarts', () => {
    expect(isLikelyCodeBug(new TypeError("Cannot read properties of undefined (reading 'price')"))).toBe(true);
    expect(isServerBug(500)).toBe(true);
    expect(isServerBug(503)).toBe(false);
    expect(isServerBug(400, '42703')).toBe(true);
    expect(isServerBug(404)).toBe(false);
  });

  it('strips query parameters and UUIDs from URLs and caps breadcrumb trail length', () => {
    expect(sanitizeUrlPath('https://x.supabase.co/rest/v1/profiles/66d2ee5a-c0da-4138-9e02-b7be99e94973?token=secret')).toBe(
      '/rest/v1/profiles/:id'
    );
    const trail = createBreadcrumbTrail(3, () => 100);
    trail.add('page', '/');
    trail.add('click', 'button');
    trail.add('page', '/baari');
    trail.add('click', 'send');
    expect(trail.snapshot()).toHaveLength(3);
    expect(trail.snapshot()[0][2]).toBe('button');
    expect(makeSessionErrorKey('Boom\nmore', 'a\nb\nc')).toBe('Boom|a|b');
  });
});
