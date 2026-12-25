// Finds code in the finished build that older phones do not know.
// Supported: iOS 15.4, Chrome 105 (Android 7 stops at 119) and Firefox 115.
// Usage: npm run build && npm run check:build
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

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
}
