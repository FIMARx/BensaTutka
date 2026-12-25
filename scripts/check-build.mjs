// Finds code in the finished build that older phones do not know.
// Supported: iOS 15.4, Chrome 105 (Android 7 stops at 119) and Firefox 115.
// Also adds up what a phone has to load before it shows anything.
// Usage: npm run build && npm run check:build
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

/** The most that the app may need before the first view, compressed, without the station list. */
export const START_LIMIT_KB = 240;

const TOO_NEW_CSS = ['light-dark(', ':root:has('];

const TOO_NEW_JS = [
  'AbortSignal.any(',
  'AbortSignal.timeout(',
  'Promise.withResolvers',
  'Object.groupBy',
  'Map.groupBy',
  'Array.fromAsync',
  '.toSorted(',
  '.toSpliced(',
  '.toReversed(',
  'URL.canParse(',
  '.isWellFormed(',
];

/** Phones that are too old for the detailed map get the simple one, so its files may be newer. */
const DETAILED_MAP = /^(vendor-maplibre|VectorMap)/;

/** One line per finding: "index.css: light-dark(" */
export function findTooNew(files) {
  return files.flatMap(({ name, text }) => {
    if (DETAILED_MAP.test(name)) return [];
    const found = name.endsWith('.css')
      ? [
          ...TOO_NEW_CSS.filter((code) => text.includes(code)),
          ...new Set(text.match(/\b\d+dvh\b/g) ?? []),
        ]
      : TOO_NEW_JS.filter((code) => text.includes(code));
    return found.map((code) => `${name}: ${code}`);
  });
}

/** kB, compressed, of the files that the start page names. The station list loads beside them. */
export function startSize(dist) {
  const markup = readFileSync(join(dist, 'index.html'), 'utf8');
  const names = [...new Set(markup.match(/\/assets\/[\w.-]+\.(?:js|css)/g) ?? [])];
  const bytes = names
    .filter((name) => !name.includes('finlandStationsAll'))
    .reduce((sum, name) => sum + gzipSync(readFileSync(join(dist, name))).length, 0);
  return bytes / 1000;
}

function readBuild(dist) {
  const read = (folder) =>
    readdirSync(folder)
      .filter((name) => /\.(css|js|html)$/.test(name))
      .map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8') }));
  return [...read(dist), ...read(join(dist, 'assets'))];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = resolve(process.argv[2] ?? 'dist');
  if (!existsSync(join(dist, 'assets'))) {
    console.error(`No build in ${dist}. Run "npm run build" first.`);
    process.exit(1);
  }
  const findings = findTooNew(readBuild(dist));
  for (const finding of findings) console.error(finding);
  if (findings.length) {
    console.error(`\n${findings.length} thing(s) that older phones do not know.`);
    process.exit(1);
  }
  console.log('Nothing in this build is too new for iOS 15.4, Chrome 105 and Firefox 115.');
  const size = startSize(dist);
  console.log(`The start needs ${size.toFixed(0)} kB (at most ${START_LIMIT_KB}).`);
  if (size > START_LIMIT_KB) {
    console.error('That is too much. Load the new part only when it is opened, see src/components/pages.ts.');
    process.exit(1);
  }
}
