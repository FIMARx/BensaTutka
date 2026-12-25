import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { START_LIMIT_KB, findTooNew, startSize } from '../scripts/check-build.mjs';

const css = (text) => [{ name: 'index.css', text }];
const js = (text, name = 'index.js') => [{ name, text }];

describe('findTooNew', () => {
  it('finds colours that iOS 17.4 and Chrome 119 do not know', () => {
    expect(findTooNew(css(':root{--a:light-dark(#fff,#000)}'))).toEqual(['index.css: light-dark(']);
  });

  it('finds a theme switch that Firefox 115 does not know', () => {
    expect(findTooNew(css(':root:has(>head>meta){color-scheme:dark}'))).toEqual([
      'index.css: :root:has(',
    ]);
  });

  it('finds dvh heights, which Chrome 105 does not know', () => {
    expect(findTooNew(css('.h{height:100dvh}'))).toEqual(['index.css: 100dvh']);
  });

  it('finds new functions, except in the files of the detailed map', () => {
    expect(findTooNew(js('AbortSignal.any([a])'))).toEqual(['index.js: AbortSignal.any(']);
    expect(findTooNew(js('AbortSignal.any([a])', 'vendor-maplibre-x.js'))).toEqual([]);
  });

  it('has nothing to say about code that old browsers know', () => {
    expect(findTooNew([...css('.h{position:fixed;inset:0}'), ...js('new AbortController()')])).toEqual([]);
  });
});

describe('startSize', () => {
  it('counts the files that the start page names, without the station list', () => {
    const dist = mkdtempSync(join(tmpdir(), 'dist-'));
    try {
      mkdirSync(join(dist, 'assets'));
      // Random bytes do not get smaller, so the sizes are known
      const add = (name, kB) => writeFileSync(join(dist, 'assets', name), randomBytes(kB * 1000));
      add('index-a.js', 30);
      add('index-b.css', 10);
      add('vendor-c.js', 20);
      add('finlandStationsAll-d.js', 50);
      add('RadarView-e.js', 40);
      writeFileSync(
        join(dist, 'index.html'),
        `<script type="module" crossorigin src="/assets/index-a.js"></script>
         <link rel="modulepreload" crossorigin href="/assets/vendor-c.js">
         <link rel="modulepreload" crossorigin href="/assets/finlandStationsAll-d.js">
         <link rel="stylesheet" crossorigin href="/assets/index-b.css">`
      );
      expect(startSize(dist)).toBeGreaterThan(59.9);
      expect(startSize(dist)).toBeLessThan(61);
    } finally {
      rmSync(dist, { recursive: true });
    }
  });

  it('has the limit of the plan', () => expect(START_LIMIT_KB).toBe(240));
});
