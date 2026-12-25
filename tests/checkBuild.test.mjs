import { describe, expect, it } from 'vitest';
import { findTooNew } from '../scripts/check-build.mjs';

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
