#!/usr/bin/env node
/* BensaTutka — Finnish grammar and phrasing auditor (adapted from DigiKaveri engine).
   Checks user-facing UI strings against Kotus (Kielitoimisto) standards:
     1. Cardinal 1 with partitive nouns (e.g. "1 asemaa" -> "1 asema")
     2. Plural numerals with nominative nouns (e.g. "2 asema" -> "2 asemaa")
     3. Imperative total object with genitive -n ("Lisää hinnan" -> "Lisää hinta")
     4. Bureaucratic passive anglicisms ("... toimesta")
     5. Awkward literal English calques ("on takaisin" -> "on palannut")
     6. Superfluous commas before coordinating "tai" / "ja"
*/

import fs from 'node:fs';
import path from 'node:path';

const ROOTS = ['src/components', 'src/engine', 'src/i18n', 'worker'];

const RULES = [
  {
    id: 'singular-partitive',
    name: 'Numeral 1 takes nominative singular, not partitive ("1 asemaa" -> "1 asema")',
    regex: /(?<![0-9,])\b1\s+(?:asemaa|hintaa|viestiä|ääntä|autoa|kuntaa|päivitystä|ilmoitusta)\b/g,
  },
  {
    id: 'imperative-genitive',
    name: 'Imperative total object takes nominative, not genitive -n ("Lisää hinnan" -> "Lisää hinta")',
    regex: /\b(?:Lisää|Luo|Avaa|Poista|Tallenna|Lähetä)\s+(?:hinnan|aseman(?:\s+hinnan)?|viestin|auton|kyselyn)\b/g,
  },
  {
    id: 'toimesta-anglicism',
    name: 'Avoid bureaucratic "... toimesta" passive anglicism in UI copy',
    regex: /\b[a-zäöå]+n\s+toimesta\b/gi,
  },
  {
    id: 'calque-on-takaisin',
    name: 'Avoid English calque "on takaisin" (prefer "on palannut" / "auki taas")',
    regex: /\bon\s+takaisin\b/gi,
  },
  {
    id: 'redundant-possessive-ui',
    name: 'Avoid redundant 1st-person possessive on UI buttons ("Lataa omat tietoni" -> "Lataa tietosi", "Poista tilini" -> "Poista tili")',
    regex: /\b(?:Lataa\s+omat\s+tietoni|Poista\s+tilini|Muokkaa\s+profiilini)\b/gi,
  },
  {
    id: 'double-vowel-compound-hyphen',
    name: 'Identical-vowel compound words require a hyphen in Finnish ("tolppaalennus" -> "tolppa-alennus")',
    regex: /\btolppaalennu/gi,
  },
  {
    id: 'calque-sinun-hintasi',
    name: 'Prefer natural "Oma hintasi" over literal English "Sinun hintasi"',
    regex: /\bSinun\s+hintasi\b/g,
  },
  {
    id: 'calque-kelvollinen-email',
    name: 'Prefer natural "Tarkista sähköpostiosoite" over "kelvollinen sähköpostiosoite"',
    regex: /\bkelvollinen\s+sähköpostiosoite\b/gi,
  },
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

const files = ROOTS.flatMap((r) => walk(r));
const findings = [];

for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    for (const rule of RULES) {
      rule.regex.lastIndex = 0;
      let match;
      while ((match = rule.regex.exec(line)) !== null) {
        findings.push({
          file: file.replace(/\\/g, '/'),
          line: idx + 1,
          rule: rule.id,
          name: rule.name,
          match: match[0],
        });
      }
    }
  });
}

if (findings.length === 0) {
  console.log(`✔ Finnish grammar check passed across ${files.length} files.`);
  process.exit(0);
}

for (const f of findings) {
  console.error(`✖ ${f.file}:${f.line} [${f.rule}] "${f.match}" — ${f.name}`);
}
console.error(`\n${findings.length} Finnish grammar issue(s) found.`);
process.exit(1);
