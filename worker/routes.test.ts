import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseVisionPylonResponse, safeDecode, serveHtmlWithMeta } from './index';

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
      '/api/scan-pylon',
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

  it('safeDecode handles malformed percent-encoding without throwing', () => {
    expect(safeDecode('Jyv%C3%A4skyl%C3%A4')).toBe('Jyväskylä');
    expect(safeDecode('%E0%A4%A')).toBeNull();
  });

  it('serveHtmlWithMeta escapes XML and does not interpret $ replacement patterns', async () => {
    const template =
      '<!doctype html><html><head>' +
      '<title>Base</title>' +
      '<meta name="description" content="Base" />' +
      '<link rel="canonical" href="https://bensatutka.fi/" />' +
      '<meta property="og:url" content="https://bensatutka.fi/" />' +
      '<meta property="og:title" content="Base" />' +
      '<meta property="og:description" content="Base" />' +
      '<meta property="og:image" content="https://bensatutka.fi/icons/icon-512.png" />' +
      '<meta name="twitter:title" content="Base" />' +
      '<meta name="twitter:description" content="Base" />' +
      '<meta name="twitter:image" content="https://bensatutka.fi/icons/icon-512.png" />' +
      '</head><body><div id="root"></div></body></html>';

    const mockEnv = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'anon',
      ASSETS: {
        fetch: async () =>
          new Response(template, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
      },
    } as unknown as Parameters<typeof serveHtmlWithMeta>[0];

    const res = await serveHtmlWithMeta(mockEnv, new Request('https://bensatutka.fi/asema/test'), {
      title: 'Test $& $\' <script>alert(1)</script>',
      description: 'Price $` $1 & <tag>',
      url: 'https://bensatutka.fi/asema/test',
    });

    const html = await res.text();
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('<title>Test $&amp; $&#39; &lt;script&gt;alert(1)&lt;/script&gt;</title>');
    expect(html).toContain('content="Price $` $1 &amp; &lt;tag&gt;"');
    expect(html.match(/<title>/g)).toHaveLength(1);
  });

  it('parseVisionPylonResponse validates JSON, normalizes Finnish fuel aliases, and drops impossible numbers', () => {
    const raw = '```json\n{"prices":{"Futura 95":"2,044","Futura 98":2.144,"Futura D":2374,"Yöpesut":50,"95E10_bad":0.50},"brand":"Neste Express","raw":"95 2.044\\n98 2.144\\nD 2.374"}\n```';
    const parsed = parseVisionPylonResponse(raw);
    expect(parsed.prices).toEqual({
      '95E10': 2.044,
      '98E5': 2.144,
      diesel: 2.374,
    });
    expect(parsed.detectedBrand).toBe('Neste Express');
  });
});
