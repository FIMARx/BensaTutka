import { HIGHEST_PRICE, LOWEST_PRICE } from './fuelMath';
import type { FuelType } from '../types/fuel';

export interface VoiceParseResult {
  prices: Partial<Record<FuelType, number>>;
  matchedFuels: FuelType[];
}

const SINGLE_WORDS: Record<string, number> = {
  nolla: 0,
  yksi: 1,
  yks: 1,
  yy: 1,
  kaksi: 2,
  kaks: 2,
  kaa: 2,
  kolme: 3,
  kol: 3,
  koo: 3,
  neljä: 4,
  nelja: 4,
  nel: 4,
  viisi: 5,
  viis: 5,
  kuusi: 6,
  kuus: 6,
  seitsemän: 7,
  seitseman: 7,
  seittemän: 7,
  seitteman: 7,
  seiska: 7,
  kahdeksan: 8,
  kaheksan: 8,
  kasi: 8,
  yhdeksän: 9,
  yhdeksan: 9,
  yheksän: 9,
  yheksan: 9,
  ysi: 9,
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};

const TEEN_WORDS: Record<string, number> = {
  kymmenen: 10,
  kymppi: 10,
  yksitoista: 11,
  ykstoista: 11,
  kaksitoista: 12,
  kakstoista: 12,
  kolmetoista: 13,
  neljätoista: 14,
  neljatoista: 14,
  viisitoista: 15,
  viistoista: 15,
  kuusitoista: 16,
  kuustoista: 16,
  seitsemäntoista: 17,
  seitsemantoista: 17,
  seittemäntoista: 17,
  seittemantoista: 17,
  kahdeksantoista: 18,
  kaheksantoista: 18,
  yhdeksäntoista: 19,
  yhdeksantoista: 19,
  yheksäntoista: 19,
  yheksantoista: 19,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS_PREFIXES: Array<[string, number]> = [
  ['yhdeksänkymmentä', 90],
  ['yhdeksankymmenta', 90],
  ['yheksänkymmentä', 90],
  ['yheksankymmenta', 90],
  ['yhdeksänkyt', 90],
  ['yheksänkyt', 90],
  ['ysikymmentä', 90],
  ['ysikyt', 90],
  ['kahdeksankymmentä', 80],
  ['kahdeksankymmenta', 80],
  ['kaheksankymmentä', 80],
  ['kaheksankymmenta', 80],
  ['kahdeksankyt', 80],
  ['kaheksankyt', 80],
  ['kasikymmentä', 80],
  ['kasikyt', 80],
  ['seitsemänkymmentä', 70],
  ['seitsemankymmenta', 70],
  ['seittemänkymmentä', 70],
  ['seittemankymmenta', 70],
  ['seitsemänkyt', 70],
  ['seittemänkyt', 70],
  ['seiskakyt', 70],
  ['kuusikymmentä', 60],
  ['kuusikymmenta', 60],
  ['kuuskymmentä', 60],
  ['kuuskyt', 60],
  ['viisikymmentä', 50],
  ['viisikymmenta', 50],
  ['viiskymmentä', 50],
  ['viiskyt', 50],
  ['neljäkymmentä', 40],
  ['neljakymmenta', 40],
  ['nelkyt', 40],
  ['kolmekymmentä', 30],
  ['kolmekymmenta', 30],
  ['kolkyt', 30],
  ['kaksikymmentä', 20],
  ['kaksikymmenta', 20],
  ['kakskymmentä', 20],
  ['kakskyt', 20],
  ['ninety', 90],
  ['eighty', 80],
  ['seventy', 70],
  ['sixty', 60],
  ['fifty', 50],
  ['forty', 40],
  ['thirty', 30],
  ['twenty', 20],
];

const FUEL_ALIASES: Array<{ pattern: RegExp; fuel: FuelType }> = [
  { pattern: /\b(?:re\s*85|re85|e\s*85|e85|etanoli|bioetanoli|re\s+kasi\s+viis)\b/gi, fuel: 'RE85' },
  { pattern: /\b(?:hvo\s*100|hvo|biodiesel|biodiiseli|neste\s*my|my\s*diesel|uusiutuva\s*diesel)\b/gi, fuel: 'HVO' },
  { pattern: /\b(?:biokaasu|maakaasu|kaasu|cng|cbg|biogas)\b/gi, fuel: 'CNG' },
  { pattern: /(^|[\s,;.!?])(?:polttoöljy|polttooljy|moottoripolttoöljy|pölö|lpo|heating\s*oil)(?=$|[\s,;.!?])/gi, fuel: 'LPO' },
  { pattern: /\b(?:98\s*e\s*5|98e5|ysikasi|ysi\s*kasi|e\s*5|98)\b/gi, fuel: '98E5' },
  { pattern: /\b(?:95\s*e\s*10|95e10|ysiviis|ysi\s*viis|e\s*10|bensa|bensiini|95)\b/gi, fuel: '95E10' },
  { pattern: /\b(?:diesel|diiseli|diisseli|diisel|nafta)\b/gi, fuel: 'diesel' },
];

/** Converts a single Finnish or English number word (0..99), including compounds like "kahdeksankymmentäyhdeksän". */
function parseNumberWord(word: string): string | null {
  if (word in TEEN_WORDS) return String(TEEN_WORDS[word]);
  if (word in SINGLE_WORDS) return String(SINGLE_WORDS[word]);

  for (const [prefix, tensVal] of TENS_PREFIXES) {
    if (word === prefix) return String(tensVal);
    if (word.startsWith(prefix)) {
      const rest = word.slice(prefix.length).replace(/^-/, '');
      if (rest in SINGLE_WORDS && SINGLE_WORDS[rest] >= 1 && SINGLE_WORDS[rest] <= 9) {
        return String(tensVal + SINGLE_WORDS[rest]);
      }
    }
  }

  return null;
}

const DECIMAL_WORDS = new Set(['pilkku', 'piste', 'point', 'dot', 'comma']);
const EURO_WORDS = new Set(['euroa', 'euro', 'euros', 'eur', 'egee', 'egellä', 'egella', 'dollar', 'dollars']);
const CENT_WORDS = new Set(['senttiä', 'senttia', 'sentti', 'snt', 'cent', 'cents']);

/** Normalizes Finnish/English spoken numbers and euro+cent phrases into decimal digit strings (iOS 15.4 safe). */
function normalizeSpokenNumbers(raw: string): string {
  let s = raw
    .toLowerCase()
    .replace(/[;:/]/g, ' ')
    .replace(/€/g, ' __EUR__ ');

  // Replace word tokens without regex lookbehind or ASCII-only \b (handles ä/ö/å cleanly and Safari 15.4 safe)
  const tokens = s.split(/\s+/).filter(Boolean);
  const converted: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const rawTok = tokens[i];
    const cleanWord = rawTok.replace(/^[^a-zäöå0-9_.-]+|[^a-zäöå0-9_.-]+$/gi, '');
    if (DECIMAL_WORDS.has(cleanWord)) {
      converted.push('.');
      continue;
    }
    if (EURO_WORDS.has(cleanWord)) {
      converted.push('__EUR__');
      continue;
    }
    if (CENT_WORDS.has(cleanWord)) {
      converted.push('__CENT__');
      continue;
    }
    const num = cleanWord ? parseNumberWord(cleanWord) : null;
    if (num !== null) {
      // Combine English/Finnish two-word tens + ones like "eighty nine" or "kaksikymmentä viisi"
      const nVal = Number(num);
      if (nVal >= 20 && nVal <= 90 && nVal % 10 === 0 && i + 1 < tokens.length) {
        const nextClean = tokens[i + 1].replace(/^[^a-zäöå0-9_.-]+|[^a-zäöå0-9_.-]+$/gi, '');
        const nextNum = nextClean ? parseNumberWord(nextClean) : null;
        if (nextNum !== null && Number(nextNum) >= 1 && Number(nextNum) <= 9) {
          converted.push(String(nVal + Number(nextNum)));
          i++;
          continue;
        }
      }
      converted.push(num);
    } else {
      converted.push(rawTok);
    }
  }
  s = converted.join(' ');

  // Convert comma decimals ("1,899") to dot decimals ("1.899")
  s = s.replace(/(\d),(\d)/g, '$1.$2');

  // Handle explicit euro + cent phrases BEFORE stripping markers:
  // "2 __EUR__ 15 __CENT__" -> "2.15", "2 __EUR__ ja 15 __CENT__" -> "2.15", "2 __EUR__ 5 __CENT__" -> "2.05"
  s = s.replace(
    /\b([0-3])\s*__EUR__\s*(?:(?:ja|and)\s+)?(\d{1,3})(?:\s*__CENT__)?\b/g,
    (_m, eur: string, cents: string) => {
      if (cents.length === 1) return `${eur}.0${cents}`;
      return `${eur}.${cents}`;
    }
  );
  // "2 __EUR__" alone -> "2.00"
  s = s.replace(/\b([1-3])\s*__EUR__\b/g, '$1.00');
  // Strip any leftover currency markers
  s = s.replace(/__(?:EUR|CENT)__/g, ' ');

  // Collapse spaced digits around a dot: "1 . 8 9 9" -> "1.899", "2 . 15" -> "2.15"
  s = s.replace(/(\d)\s*\.\s*(\d+(?:\s+\d+){0,3})/g, (_m, a: string, rest: string) => {
    return `${a}.${rest.replace(/\s+/g, '')}`;
  });

  // Join 4 consecutive single-digit tokens like "1 8 9 9" -> "1899"
  s = s.replace(/\b(\d)\s+(\d)\s+(\d)\s+(\d)\b/g, '$1$2$3$4');
  // Join 3 consecutive single-digit tokens ("1 8 9" -> "189")
  s = s.replace(/\b([1-3])\s+(\d)\s+(\d)\b/g, '$1$2$3');
  // Join "euro + two-digit cents" spoken without "euroa" ("2 15" -> "2.15", "1 89" -> "1.89")
  s = s.replace(/\b([1-3])\s+(\d{2})\b/g, '$1.$2');

  return s.replace(/\s+/g, ' ').trim();
}

function parseCandidatePrice(token: string, fuel: FuelType): number | null {
  const cleaned = token.replace(',', '.').trim();
  if (!/^\d+(?:\.\d{1,3})?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  let euros = num;
  if (euros >= 1000 && euros <= 4500) {
    euros = euros / 1000;
  } else if (euros >= 100 && euros <= 450) {
    euros = euros / 100;
  }
  euros = Number(euros.toFixed(3));
  if (euros < LOWEST_PRICE[fuel] || euros > HIGHEST_PRICE) return null;
  return euros;
}

/**
 * Parses a Finnish or English spoken transcript into valid station fuel prices.
 * Supports:
 * - "diesel kaksi euroa viisitoista senttiä" -> { diesel: 2.15 }
 * - "ysiviis yks pilkku kasi ysi ysi" -> { '95E10': 1.899 }
 * - "ysiviis yksi euro kahdeksankymmentäyhdeksän senttiä" -> { '95E10': 1.89 }
 */
export function parseVoicePrices(
  transcript: string,
  fallbackFuel: FuelType | null = null
): VoiceParseResult {
  const raw = transcript.trim();
  if (!raw) return { prices: {}, matchedFuels: [] };

  // Tag fuel keywords BEFORE normalizing spoken digits so "ysi viis" -> 95E10 instead of "9 5"
  let tagged = raw.toLowerCase();
  for (const { pattern, fuel } of FUEL_ALIASES) {
    tagged = tagged.replace(pattern, ` __FUEL_${fuel}__ `);
  }

  const normalized = normalizeSpokenNumbers(tagged);
  const prices: Partial<Record<FuelType, number>> = {};
  const matchedFuels: FuelType[] = [];

  const markerRe = /__fuel_(95e10|98e5|diesel|re85|hvo|cng|lpo)__/gi;
  const canonicalFuel: Record<string, FuelType> = {
    '95e10': '95E10',
    '98e5': '98E5',
    diesel: 'diesel',
    re85: 'RE85',
    hvo: 'HVO',
    cng: 'CNG',
    lpo: 'LPO',
  };
  const markers: Array<{ fuel: FuelType; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(normalized)) !== null) {
    markers.push({
      fuel: canonicalFuel[m[1].toLowerCase()],
      start: m.index,
      end: m.index + m[0].length,
    });
  }

  if (markers.length > 0) {
    for (let i = 0; i < markers.length; i++) {
      const current = markers[i];
      const nextStart = i + 1 < markers.length ? markers[i + 1].start : normalized.length;
      const slice = normalized.slice(current.end, nextStart);
      const numTokens = slice.match(/\d+(?:\.\d{1,3})?/g) ?? [];
      for (const tok of numTokens) {
        const val = parseCandidatePrice(tok, current.fuel);
        if (val !== null) {
          prices[current.fuel] = val;
          if (!matchedFuels.includes(current.fuel)) matchedFuels.push(current.fuel);
          break;
        }
      }
    }
    return { prices, matchedFuels };
  }

  // No explicit fuel label spoken: if the user focused a specific fuel row, fill it with the first valid price.
  if (fallbackFuel) {
    const numTokens = normalized.match(/\d+(?:\.\d{1,3})?/g) ?? [];
    for (const tok of numTokens) {
      const val = parseCandidatePrice(tok, fallbackFuel);
      if (val !== null) {
        prices[fallbackFuel] = val;
        matchedFuels.push(fallbackFuel);
        break;
      }
    }
  }

  return { prices, matchedFuels };
}

export interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    length: number;
    [index: number]: { transcript: string };
  }>;
}

export interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechCtor = new () => BrowserSpeechRecognition;

export function getSpeechRecognitionCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isVoiceRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}
