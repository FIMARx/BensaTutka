import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const files = readdirSync('src', { recursive: true })
  .map(String)
  .filter((name) => /\.(tsx|css)$/.test(name));

/** Every size under 12 px, as "App.tsx:12 text-[11px]" */
const small = files.flatMap((name) =>
  readFileSync(join('src', name), 'utf8')
    .split('\n')
    .flatMap((line, i) =>
      [...line.matchAll(/text-\[([\d.]+)px\]|font-size:\s*([\d.]+)px/g)]
        .filter(([, inClass, inCss]) => Number(inClass ?? inCss) < 12)
        .map(([found]) => `${name}:${i + 1} ${found}`)
    )
);

// Becomes a normal test when every text has been made large enough
it.fails('no text is smaller than 12 px', () => expect(small).toEqual([]));
