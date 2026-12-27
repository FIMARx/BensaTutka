import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function loadRunWorkerFirst(): string[] {
  const raw = readFileSync('wrangler.jsonc', 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const config = JSON.parse(raw) as { assets?: { run_worker_first?: string[] } };
  return config.assets?.run_worker_first ?? [];
}

/** Matches a concrete URL pathname against Cloudflare Workers' `run_worker_first` glob patterns. */
function matchesRunWorkerFirst(pathname: string, patterns: string[]): boolean {
  return patterns.some((pattern) => {
    if (pattern.startsWith('!')) return false;
    if (pattern === pathname) return true;
    if (pattern.endsWith('/*')) {
      const prefix = pattern.slice(0, -1); // keeps trailing '/'
      return pathname.startsWith(prefix);
    }
    if (pattern.endsWith('*')) {
      return pathname.startsWith(pattern.slice(0, -1));
    }
    return false;
  });
}

describe('Cloudflare Worker SSR & API route sync with wrangler.jsonc', () => {
  const runWorkerFirst = loadRunWorkerFirst();
  const workerSource = readFileSync('worker/index.ts', 'utf8');

  it('covers every critical API and SSR route in assets.run_worker_first', () => {
    const criticalPaths = [
      '/',
      '/api/health',
      '/api/weather',
      '/api/market',
      '/api/prices.json',
      '/api/og/station/fi-n-404475753',
      '/api/og/town/espoo',
      '/asema/fi-n-404475753',
      '/kuski/FIMARx',
      '/hinnat/espoo',
      '/halvimmat',
      '/ketju/neste',
      '/tie/vt4',
      '/sitemap.xml',
    ];

    const missing = criticalPaths.filter((p) => !matchesRunWorkerFirst(p, runWorkerFirst));
    expect(missing).toEqual([]);
  });

  it('automatically catches any new pathname route added to worker/index.ts missing from wrangler.jsonc', () => {
    const exactMatches = [...workerSource.matchAll(/pathname === '(\/[^']*)'/g)].map((m) => m[1]);
    const regexMatches = [...workerSource.matchAll(/pathname\.match\(\/\^\\(\/[^/\\(]+)/g)].map((m) => `${m[1]}/sample`);
    const prefixMatches = [...workerSource.matchAll(/pathname\.startsWith\('(\/[^']+)'\)/g)].map((m) =>
      m[1].endsWith('/') ? `${m[1]}sample` : m[1]
    );

    const discovered = [...new Set([...exactMatches, ...regexMatches, ...prefixMatches])].filter(
      (p) => !p.endsWith('/') || p === '/'
    );
    expect(discovered.length).toBeGreaterThanOrEqual(10);

    const missing = discovered.filter((p) => !matchesRunWorkerFirst(p, runWorkerFirst));
    expect(missing).toEqual([]);
  });

  it('every /ketju/* and /tie/* route listed in sitemap staticPaths is handled by CHAIN_MAP / HIGHWAY_MAP', () => {
    const staticBlock = workerSource.match(/const staticPaths = \[([\s\S]*?)\];/)?.[1] ?? '';
    const staticPaths = [...staticBlock.matchAll(/'(\/[^']+)'/g)].map((m) => m[1]);
    expect(staticPaths.length).toBeGreaterThan(5);

    const chainBlock = workerSource.match(/const CHAIN_MAP[\s\S]*?=\s*\{([\s\S]*?)\};/)?.[1] ?? '';
    const highwayBlock = workerSource.match(/const HIGHWAY_MAP[\s\S]*?=\s*\{([\s\S]*?)\};/)?.[1] ?? '';

    for (const p of staticPaths) {
      if (p.startsWith('/ketju/')) {
        const slug = p.slice('/ketju/'.length);
        expect(chainBlock, `Missing CHAIN_MAP entry for ${p}`).toMatch(new RegExp(`\\b${slug}\\s*:`));
      } else if (p.startsWith('/tie/')) {
        const slug = p.slice('/tie/'.length);
        expect(highwayBlock, `Missing HIGHWAY_MAP entry for ${p}`).toMatch(new RegExp(`\\b${slug}\\s*:`));
      }
    }
  });
});
