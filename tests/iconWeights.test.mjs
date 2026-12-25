import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { dropIconWeights, UNUSED_WEIGHTS } from '../scripts/icon-weights.mjs';

const pump = readFileSync('node_modules/@phosphor-icons/react/dist/defs/GasPump.es.js', 'utf8');
const weightsIn = (source) => [...source.matchAll(/\[\s*"(\w+)",/g)].map((m) => m[1]);

it('removes the wanted weights and leaves the others as they are', () => {
  expect(weightsIn(pump)).toEqual(['bold', 'duotone', 'fill', 'light', 'regular', 'thin']);
  const small = dropIconWeights(pump, ['thin', 'light']);
  expect(weightsIn(small)).toEqual(['bold', 'duotone', 'fill', 'regular']);
  expect(small.length).toBeLessThan(pump.length * 0.8);
  for (const path of pump.match(/d: "[^"]+"/g).slice(0, 4)) expect(small).toContain(path);
});

it('stops when an icon file looks different than expected', () => {
  expect(() => dropIconWeights('export default 1;', ['thin'])).toThrow(/thin/);
});

it('no page uses a weight that is removed', () => {
  const used = readdirSync('src', { recursive: true })
    .map(String)
    .filter((name) => name.endsWith('.tsx'))
    .flatMap((name) => readFileSync(join('src', name), 'utf8').match(/weight=("\w+"|\{[^}]*\})/g) ?? []);
  expect(used.length).toBeGreaterThan(50);
  for (const weight of UNUSED_WEIGHTS) {
    expect(used.filter((u) => new RegExp(`['"]${weight}['"]`).test(u))).toEqual([]);
  }
});
