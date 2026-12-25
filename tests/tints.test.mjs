import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// Browsers without color-mix() (Chrome 105, Safari 15 and 16.0) ignore the "/55" in
// bg-[var(--accent-primary-soft)]/55 and paint the whole tint: too strong for the text on it.
// Colours that are see-through already get a token of their own instead, like --accent-primary-faint.
const css = readFileSync('src/styles/index.css', 'utf8');
const SEE_THROUGH = [...css.matchAll(/^\s*(--[\w-]+):[^;]*rgba\(/gm)].map((m) => m[1]);

it('never thins out a background that is see-through already', () => {
  expect(SEE_THROUGH).toContain('--accent-primary-soft');
  const found = readdirSync('src', { recursive: true })
    .map(String)
    .filter((file) => file.endsWith('.tsx'))
    .flatMap((file) =>
      [...readFileSync(join('src', file), 'utf8').matchAll(/bg-\[var\((--[\w-]+)\)\]\/\d+/g)]
        .filter((m) => SEE_THROUGH.includes(m[1]))
        .map((m) => `${file}: ${m[0]}`)
    );
  expect(found).toEqual([]);
});
