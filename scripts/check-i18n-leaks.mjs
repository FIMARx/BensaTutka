#!/usr/bin/env node
/* BensaTutka — Untranslated Finnish/English Language-Leak Checker (adapted from DigiKaveri english-words.mjs).
   Scans:
     1. The `en` dictionary block in src/i18n/translations.ts for stray Finnish characters (ä/ö/å) or Finnish UI words.
     2. Inline `fi ? '...' : '...'` / `lang === 'fi' ? '...' : '...'` string ternaries across src/ for Finnish leaking into the EN branch.
*/

import fs from 'node:fs';
import path from 'node:path';

const ROOTS = ['src/components', 'src/engine', 'src/i18n', 'src/App.tsx'];

// Distinctly Finnish UI words that should never appear in English UI copy
const FI_ONLY_WORDS = new Set([
  'asema', 'asemat', 'asemaa', 'hinta', 'hinnat', 'hintaa', 'halvin', 'lähin',
  'tankkaus', 'tankkasin', 'päivitä', 'ilmoita', 'kunta', 'viikko', 'kirjaudu',
  'asetukset', 'autotalli', 'bensabaari', 'kuskit', 'reitti', 'tutka', 'edut',
  'tallenna', 'peruuta', 'poista', 'sulje', 'valmis', 'ladataan', 'odottaa',
  'polttoaine', 'kiertotie', 'talvikeli', 'kesäkeli', 'kulutus', 'säästö',
  'viesti', 'kysely', 'jäähy', 'säännöt', 'hyväksy',
]);

// Brand / place / domain words that legitimately appear in English UI copy too
const ALLOWED_IN_EN = new Set([
  'bensatutka', 'bensabaari', 's-bonus', 's-etukortti', 's-ryhmä', 'k-plussa',
  'neste', 'abc-mobiili', 'jyväskylä', 'seuraava', 'ä', 'ö', 'å',
  'hyvinkää', 'järvenpää', 'mäntsälä', 'lappeenranta', 'seinäjoki', 'hämeenlinna',
]);

function walk(target, out = []) {
  if (!fs.existsSync(target)) return out;
  const stat = fs.statSync(target);
  if (stat.isFile()) {
    out.push(target);
    return out;
  }
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

function findFinnishLeaks(text) {
  const lower = text.toLowerCase();
  const leaks = [];
  const words = lower.match(/[\p{L}-]+/gu) ?? [];
  for (const w of words) {
    if (ALLOWED_IN_EN.has(w)) continue;
    if (FI_ONLY_WORDS.has(w) || /[äöå]/.test(w)) {
      leaks.push(w);
    }
  }
  return [...new Set(leaks)];
}

const files = ROOTS.flatMap((r) => walk(r));
const findings = [];

// 1. Check inline single-line `fi ? '...' : '...'` and `lang === 'fi' ? '...' : '...'`
const TERNARY_RE = /\b(?:fi|lang\s*===\s*['"]fi['"])\s*\?\s*(['"`])(?:\\.|(?!\1).)*\1\s*:\s*(['"`])((?:\\.|(?!\2).)*)\2/g;

for (const file of files) {
  const rel = file.replace(/\\/g, '/');
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    TERNARY_RE.lastIndex = 0;
    let m;
    while ((m = TERNARY_RE.exec(line)) !== null) {
      const enText = m[3];
      const leaks = findFinnishLeaks(enText);
      if (leaks.length > 0) {
        findings.push({ file: rel, line: idx + 1, text: enText, leaks });
      }
    }
  });
}

// 2. Check the `en:` section inside src/i18n/translations.ts
const transPath = 'src/i18n/translations.ts';
if (fs.existsSync(transPath)) {
  const lines = fs.readFileSync(transPath, 'utf8').split(/\r?\n/);
  let inEn = false;
  lines.forEach((line, idx) => {
    if (/^\s*en:\s*\{/.test(line)) {
      inEn = true;
      return;
    }
    if (inEn && /^\s*fi:\s*\{/.test(line)) {
      inEn = false;
      return;
    }
    if (!inEn) return;
    const strMatches = [...line.matchAll(/:\s*(['"])((?:\\.|(?!\1).)*)\1/g)];
    for (const sm of strMatches) {
      const leaks = findFinnishLeaks(sm[2]);
      if (leaks.length > 0) {
        findings.push({ file: transPath, line: idx + 1, text: sm[2], leaks });
      }
    }
  });
}

if (findings.length === 0) {
  console.log(`✔ Language-leak check passed across ${files.length} files (zero Finnish leaks in EN UI).`);
  process.exit(0);
}

for (const f of findings) {
  console.error(`✖ ${f.file}:${f.line} Finnish leak [${f.leaks.join(', ')}] in EN string: "${f.text}"`);
}
console.error(`\n${findings.length} language leak(s) found.`);
process.exit(1);
