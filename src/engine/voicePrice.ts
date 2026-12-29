import { HIGHEST_PRICE, LOWEST_PRICE } from './fuelMath';
import type { FuelType } from '../types/fuel';

export interface VoiceParseResult {
  prices: Partial<Record<FuelType, number>>;
  matchedFuels: FuelType[];
}

export interface VoiceBestParseResult extends VoiceParseResult {
  chosenTranscript: string;
}

/**
 * Collapses Finnish/accented spelling variations into a phonetic skeleton:
 * - folds ä -> a, ö -> o, å -> o
 * - collapses repeated vowels and consonants ("kuusi" and "kusi" -> "kusi", "senttiä" and "sentiä" -> "sentia")
 * Used ONLY as a fallback when exact dictionary matching misses, so non-native
 * speakers who shorten long Finnish vowels or double consonants are still understood.
 */
function phoneticSkeleton(word: string): string {
  return word
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/å/g, 'o')
    .replace(/([a-z])\1+/g, '$1');
}

const SINGLE_WORDS: Record<string, number> = {
  // Finnish 0-9 + colloquial + inflected + common non-native STT mishearings
  nolla: 0,
  nollaa: 0,
  nollan: 0,
  nollat: 0,
  yksi: 1,
  yks: 1,
  yy: 1,
  yxi: 1,
  ykkönen: 1,
  ykkonen: 1,
  yhden: 1,
  yhen: 1,
  yhtä: 1,
  yhta: 1,
  kaksi: 2,
  kaks: 2,
  kaa: 2,
  kaxi: 2,
  kakkonen: 2,
  kahden: 2,
  kahen: 2,
  kahta: 2,
  kolme: 3,
  kolm: 3,
  kol: 3,
  koo: 3,
  kolmonen: 3,
  kolmen: 3,
  kolmea: 3,
  neljä: 4,
  nelja: 4,
  neliä: 4,
  nelia: 4,
  nel: 4,
  nelonen: 4,
  neljän: 4,
  neljan: 4,
  neljää: 4,
  neljaa: 4,
  viisi: 5,
  viis: 5,
  fiisi: 5,
  vitonen: 5,
  viiden: 5,
  viittä: 5,
  viitta: 5,
  kuusi: 6,
  kuus: 6,
  kusi: 6, // Very common non-native Finnish pronunciation of "kuusi" (short u)
  kutonen: 6,
  kuuden: 6,
  kuutta: 6,
  seitsemän: 7,
  seitseman: 7,
  seittemän: 7,
  seitteman: 7,
  seitsämän: 7,
  seitsaman: 7,
  seitemän: 7,
  seiteman: 7,
  seiska: 7,
  seiskan: 7,
  kahdeksan: 8,
  kaheksan: 8,
  kadeksan: 8,
  kahdeksa: 8,
  kaheksa: 8,
  kasi: 8,
  kasin: 8,
  yhdeksän: 9,
  yhdeksan: 9,
  yheksän: 9,
  yheksan: 9,
  ydeksän: 9,
  ydeksan: 9,
  yhdeksä: 9,
  ysi: 9,
  ysin: 9,
  // English 0-9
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

// Carefully curated phonetic-skeleton single-digit map (only safe, unambiguous skeletons)
const SKELETON_SINGLES: Record<string, number> = {
  nola: 0,
  yksi: 1,
  yks: 1,
  yk: 1,
  kaksi: 2,
  kaks: 2,
  kolme: 3,
  nelja: 4,
  nelia: 4,
  visi: 5,
  vis: 5,
  fisi: 5,
  kusi: 6,
  kus: 6,
  seitseman: 7,
  seiteman: 7,
  seitsaman: 7,
  seiska: 7,
  kahdeksan: 8,
  kaheksan: 8,
  kadeksan: 8,
  kasi: 8,
  yhdeksan: 9,
  yheksan: 9,
  ydeksan: 9,
  ysi: 9,
};

const TEEN_WORDS: Record<string, number> = {
  kymmenen: 10,
  kymppi: 10,
  kympin: 10,
  kymppia: 10,
  kymppiä: 10,
  kymmentä: 10,
  kymmenta: 10,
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
  ['ydeksänkymmentä', 90],
  ['ydeksankymmenta', 90],
  ['yhdeksänkyt', 90],
  ['yheksänkyt', 90],
  ['ysikymmentä', 90],
  ['ysikymmenta', 90],
  ['ysikyt', 90],
  ['kahdeksankymmentä', 80],
  ['kahdeksankymmenta', 80],
  ['kaheksankymmentä', 80],
  ['kaheksankymmenta', 80],
  ['kadeksankymmentä', 80],
  ['kadeksankymmenta', 80],
  ['kahdeksankyt', 80],
  ['kaheksankyt', 80],
  ['kasikymmentä', 80],
  ['kasikymmenta', 80],
  ['kasikyt', 80],
  ['seitsemänkymmentä', 70],
  ['seitsemankymmenta', 70],
  ['seittemänkymmentä', 70],
  ['seittemankymmenta', 70],
  ['seitsämänkymmentä', 70],
  ['seitemänkymmentä', 70],
  ['seitsemänkyt', 70],
  ['seittemänkyt', 70],
  ['seiskakymmentä', 70],
  ['seiskakyt', 70],
  ['kuusikymmentä', 60],
  ['kuusikymmenta', 60],
  ['kuuskymmentä', 60],
  ['kuuskymmenta', 60],
  ['kusikymmentä', 60],
  ['kusikymmenta', 60],
  ['kuuskyt', 60],
  ['kuusikyt', 60],
  ['viisikymmentä', 50],
  ['viisikymmenta', 50],
  ['viiskymmentä', 50],
  ['viiskymmenta', 50],
  ['viiskyt', 50],
  ['viisikyt', 50],
  ['neljäkymmentä', 40],
  ['neljakymmenta', 40],
  ['neliäkymmentä', 40],
  ['nelkymmentä', 40],
  ['nelkyt', 40],
  ['neljäkyt', 40],
  ['kolmekymmentä', 30],
  ['kolmekymmenta', 30],
  ['kolkymmentä', 30],
  ['kolkyt', 30],
  ['kolmekyt', 30],
  ['kaksikymmentä', 20],
  ['kaksikymmenta', 20],
  ['kakskymmentä', 20],
  ['kakskymmenta', 20],
  ['kakskyt', 20],
  ['kaksikyt', 20],
  ['ninety', 90],
  ['eighty', 80],
  ['seventy', 70],
  ['sixty', 60],
  ['fifty', 50],
  ['forty', 40],
  ['fourty', 40],
  ['thirty', 30],
  ['twenty', 20],
];

const HUNDRED_PREFIXES: Array<[string, number]> = [
  ['kolmesataa', 300],
  ['kolmesata', 300],
  ['kolsataa', 300],
  ['kaksisataa', 200],
  ['kaksisata', 200],
  ['kakssataa', 200],
  ['kakssata', 200],
  ['yksisataa', 100],
  ['ykssataa', 100],
  ['sataa', 100],
  ['sata', 100],
];

const DECIMAL_WORDS = new Set([
  'pilkku',
  'pilku',
  'pilkkua',
  'piste',
  'pistettä',
  'pistetta',
  'komma',
  'comma',
  'point',
  'dot',
]);

const EURO_WORDS = new Set([
  'euroa',
  'euro',
  'euroo',
  'euron',
  'eurot',
  'euroon',
  'euros',
  'eur',
  'e',
  'egee',
  'egellä',
  'egella',
  'ekee',
  'ekellä',
  'dollar',
  'dollars',
]);

const CENT_WORDS = new Set([
  'senttiä',
  'senttia',
  'sentti',
  'senttii',
  'sentin',
  'sentit',
  'sentiä',
  'sentia',
  'senti',
  'snt',
  'cent',
  'cents',
  'c',
]);

const HALF_WORDS = new Set(['puoli', 'puol', 'puolet', 'half']);
const TEN_SUFFIX_WORDS = new Set(['kymmentä', 'kymmenta', 'kymment', 'kymentä', 'kymenta', 'kymppiä', 'kymppia', 'kyt', 'kytä', 'kyta']);
const TEEN_SUFFIX_WORDS = new Set(['toista', 'toist', 'tosta']);
const HUNDRED_WORDS = new Set(['sata', 'sataa', 'hundred']);
const JOIN_WORDS = new Set(['ja', 'and']);

// Unambiguous fuel aliases that NEVER collide with price cents (safe to tag anywhere)
const SAFE_FUEL_ALIASES: Array<{ pattern: RegExp; fuel: FuelType }> = [
  {
    pattern: /(^|[\s,;.!?])(?:re\s*85|re85|e\s*85|e85|r\s*e\s*85|är\s*ee\s*85|etanol[a-zäöå]*|bioetanol[a-zäöå]*|ethanol|flex\s*fuel|viinabens[a-zäöå]*|re\s+kasi\s+viis[a-zäöå]*)(?=$|[\s,;.!?])/gi,
    fuel: 'RE85',
  },
  {
    pattern: /(^|[\s,;.!?])(?:hvo\s*100|hvo|h\s+v\s+o|hoo\s*vee\s*oo|biodies[a-zäöå]*|biodiis[a-zäöå]*|neste\s*(?:my|myy|mai)|my\s*diesel|myy\s*diesel|uusiutuv[a-zäöå]*\s*(?:diesel[a-zäöå]*|diisel[a-zäöå]*)?|renewable\s*diesel)(?=$|[\s,;.!?])/gi,
    fuel: 'HVO',
  },
  {
    pattern: /(^|[\s,;.!?])(?:biokaas[a-zäöå]*|maakaas[a-zäöå]*|kaasu[a-zäöå]*|gasum|cng|cbg|biogas|methane)(?=$|[\s,;.!?])/gi,
    fuel: 'CNG',
  },
  {
    pattern: /(^|[\s,;.!?])(?:poltto[öo]ljy[a-zäöå]*|moottori\s*poltto[öo]ljy[a-zäöå]*|mp[öo]|m\s+p\s+[öo]|äm\s*pee\s*[öo][öo]?|p[öo]l[öo][a-zäöå]*|l[öo]p[öo][a-zäöå]*|punai(?:nen|sta)\s*diesel[a-zäöå]*|lpo|heating\s*oil|fuel\s*oil|red\s*diesel)(?=$|[\s,;.!?])/gi,
    fuel: 'LPO',
  },
  {
    pattern: /(^|[\s,;.!?])(?:ev|s[äa]hk[öo][a-zäöå]*|lataus[a-zäöå]*|pikalataus[a-zäöå]*|charging|electric)(?=$|[\s,;.!?])/gi,
    fuel: 'EV',
  },
  {
    pattern: /(^|[\s,;.!?])(?:98\s*e\s*5|98e5|ysikasi[a-zäöå]*|ysi\s*kasi[a-zäöå]*|ysikahdeksa[a-zäöå]*|ysi\s*kahdeksa[a-zäöå]*|e\s*5|ee\s*viis[a-zäöå]*)(?=$|[\s,;.!?])/gi,
    fuel: '98E5',
  },
  {
    pattern: /(^|[\s,;.!?])(?:95\s*e\s*10|95e10|ysiviis[a-zäöå]*|ysi\s*viis[a-zäöå]*|ysivito[a-zäöå]*|ysi\s*vito[a-zäöå]*|e\s*10|ee\s*kymp[a-zäöå]*|bens[a-zäöå]*|bensiin[a-zäöå]*|petrol|gasoline|unleaded)(?=$|[\s,;.!?])/gi,
    fuel: '95E10',
  },
  {
    pattern: /(^|[\s,;.!?])(?:di+[sz]el[a-zäöå]*|ti+[sz]el[a-zäöå]*|di+ss?el[a-zäöå]*|diese[a-zäöå]*|nafta[a-zäöå]*)(?=$|[\s,;.!?])/gi,
    fuel: 'diesel',
  },
];

function lookupSingle(word: string): number | null {
  if (word in SINGLE_WORDS) return SINGLE_WORDS[word];
  const skel = phoneticSkeleton(word);
  if (skel in SKELETON_SINGLES) return SKELETON_SINGLES[skel];
  return null;
}

/**
 * Parses a single Finnish or English number word (0..399), including:
 * - exact singles/teens/tens
 * - Finnish compounds ("kahdeksankymmentäyhdeksän", "kaksisataaviisitoista", "sataysiviis")
 * - phonetic/accented Finnish forms ("viisitosta", "kusikymmentä", "kadeksantoista", "neliäkymmentä")
 */
function parseNumberWord(rawWord: string): number | null {
  const word = rawWord.toLowerCase();
  if (!word) return null;

  if (word in TEEN_WORDS) return TEEN_WORDS[word];
  if (word in SINGLE_WORDS) return SINGLE_WORDS[word];

  // Compound hundreds: "kaksisataaviisitoista", "satakahdeksankymmentäyhdeksän", "sataysiviis"
  for (const [prefix, hVal] of HUNDRED_PREFIXES) {
    if (word === prefix) return hVal;
    if (word.startsWith(prefix) && word.length > prefix.length) {
      const rest = word.slice(prefix.length).replace(/^-/, '');
      const restVal = parseNumberWord(rest);
      if (restVal !== null && restVal >= 0 && restVal <= 99) {
        return hVal + restVal;
      }
    }
  }

  // Exact tens prefixes + optional ones ("kahdeksankymmentäyhdeksän", "kakskytviis")
  for (const [prefix, tensVal] of TENS_PREFIXES) {
    if (word === prefix) return tensVal;
    if (word.startsWith(prefix)) {
      const rest = word.slice(prefix.length).replace(/^-/, '');
      const ones = lookupSingle(rest);
      if (ones !== null && ones >= 1 && ones <= 9) {
        return tensVal + ones;
      }
    }
  }

  // Phonetic skeleton fallback for accented teens: "<1..9> + toista/toist/tosta"
  const skel = phoneticSkeleton(word);
  if (skel in SKELETON_SINGLES) return SKELETON_SINGLES[skel];

  const teenMatch = skel.match(/^([a-z]+?)(?:toista|toist|tosta)$/);
  if (teenMatch) {
    const stem = lookupSingle(teenMatch[1]);
    if (stem !== null && stem >= 1 && stem <= 9) {
      return 10 + stem;
    }
  }

  // Phonetic skeleton fallback for accented tens (+ optional ones): "<2..9> + kymenta/kyment/kyt + [1..9]"
  const tensMatch = skel.match(/^([a-z]+?)(?:kymenta|kyment|kymen|kympia|kympi|kyta|kyt)([a-z]*)$/);
  if (tensMatch) {
    const stem = lookupSingle(tensMatch[1]);
    if (stem !== null && stem >= 2 && stem <= 9) {
      const tail = tensMatch[2];
      if (!tail) return stem * 10;
      const ones = lookupSingle(tail);
      if (ones !== null && ones >= 1 && ones <= 9) {
        return stem * 10 + ones;
      }
    }
  }

  // Phonetic skeleton fallback for accented hundreds: "<1..3>? + sata + [0..99]"
  const hunMatch = skel.match(/^([a-z]*?)sata([a-z]*)$/);
  if (hunMatch) {
    const multStem = hunMatch[1] ? lookupSingle(hunMatch[1]) : 1;
    if (multStem !== null && multStem >= 1 && multStem <= 3) {
      const tail = hunMatch[2];
      if (!tail) return multStem * 100;
      const restVal = parseNumberWord(tail);
      if (restVal !== null && restVal >= 0 && restVal <= 99) {
        return multStem * 100 + restVal;
      }
    }
  }

  return null;
}

function isDecimalWord(word: string): boolean {
  if (DECIMAL_WORDS.has(word)) return true;
  const skel = phoneticSkeleton(word);
  return skel === 'pilku' || skel === 'pilkua' || skel === 'piste' || skel === 'koma';
}

function isEuroWord(word: string): boolean {
  if (EURO_WORDS.has(word)) return true;
  const skel = phoneticSkeleton(word);
  return skel === 'euro' || skel === 'euroa' || skel === 'euron' || skel === 'eurot' || skel === 'eur';
}

function isCentWord(word: string): boolean {
  if (CENT_WORDS.has(word)) return true;
  const skel = phoneticSkeleton(word);
  return skel === 'sentia' || skel === 'senti' || skel === 'sentin' || skel === 'sentit' || skel === 'cent' || skel === 'cents';
}

/**
 * Checks whether a numeric/spoken "95" or "98" token at index `i` is acting as a FUEL name
 * (e.g. "95 1,899", "yhdeksänkymmentäviisi 1,95", "ninety five one eighty nine")
 * rather than part of a price (e.g. "diesel 1,95", "diesel 1 euro 95 cents", "diesel 1.98").
 */
function isPriceContextAround(tokens: string[], idx: number): boolean {
  const prev = idx > 0 ? tokens[idx - 1] : '';
  const prev2 = idx > 1 ? tokens[idx - 2] : '';
  const next = idx + 1 < tokens.length ? tokens[idx + 1] : '';

  // Immediately followed by cents ("95 senttiä", "98 cents") -> it's cents, NOT a fuel!
  if (next === '__CENT__') return true;
  // Immediately preceded by euro marker or decimal dot ("1 __EUR__ 95", "1 . 95") -> it's cents!
  if (prev === '__EUR__' || prev === '.') return true;
  if (JOIN_WORDS.has(prev) && prev2 === '__EUR__') return true;
  // Preceded by a bare euro digit ("1 95", "2 95") -> it's cents!
  if (/^[0-3]$/.test(prev)) return true;
  if (JOIN_WORDS.has(prev) && /^[0-3]$/.test(prev2)) return true;

  return false;
}

/** Normalizes Finnish/English spoken numbers and euro+cent phrases into decimal digit strings (iOS 15.4 safe). */
function normalizeSpokenNumbers(raw: string): string {
  let s = raw
    .toLowerCase()
    // Keep decimal commas/dots attached to digits, separate € and compact "2e15" / "2,15e" / "15snt"
    .replace(/€/g, ' __EUR__ ')
    .replace(/(\d)\s*e\s*(\d{1,3})\b/g, '$1 __EUR__ $2')
    .replace(/(\d(?:[.,]\d{1,3})?)(?:€|eur|e)(?=$|[\s,;.!?])/gi, '$1 __EUR__ ')
    .replace(/(\d+)(?:snt|c)(?=$|[\s,;.!?])/gi, '$1 __CENT__ ')
    // Clock-time formatting from STT ("2:15" -> "2.15", "1:89" -> "1.89")
    .replace(/\b([0-3]):(\d{2,3})\b/g, '$1.$2')
    .replace(/[;:/]/g, ' ');

  // Convert comma decimals ("1,899", "2,15") to dot decimals BEFORE tokenizing so commas don't split numbers
  s = s.replace(/(\d),(\d)/g, '$1.$2');

  const rawTokens = s.split(/\s+/).filter(Boolean);
  const tokens: string[] = [];

  // Pass 1: convert words to numbers/markers and reassemble split Finnish compounds
  // e.g. "viisi toista" -> "15", "kahdeksan kymmentä yhdeksän" -> "89", "kaksi sataa viisitoista" -> "215"
  for (let i = 0; i < rawTokens.length; i++) {
    const rawTok = rawTokens[i];
    if (rawTok.startsWith('__fuel_') || rawTok === '__EUR__' || rawTok === '__CENT__') {
      tokens.push(rawTok);
      continue;
    }

    const cleanWord = rawTok.replace(/^[^a-zäöå0-9_.-]+|[^a-zäöå0-9_.-]+$/gi, '');
    if (!cleanWord) continue;

    if (isDecimalWord(cleanWord)) {
      tokens.push('.');
      continue;
    }
    if (isEuroWord(cleanWord)) {
      // Avoid turning standalone English "e" inside "e 10" (already tagged above) or noise into euro unless near a digit
      if (cleanWord === 'e') {
        const prevTok = tokens[tokens.length - 1] ?? '';
        if (!/^\d+(?:\.\d+)?$/.test(prevTok)) {
          tokens.push(cleanWord);
          continue;
        }
      }
      tokens.push('__EUR__');
      continue;
    }
    if (isCentWord(cleanWord)) {
      if (cleanWord === 'c') {
        const prevTok = tokens[tokens.length - 1] ?? '';
        if (!/^\d+$/.test(prevTok)) {
          tokens.push(cleanWord);
          continue;
        }
      }
      tokens.push('__CENT__');
      continue;
    }
    if (HALF_WORDS.has(cleanWord)) {
      tokens.push('__HALF__');
      continue;
    }

    // Already a numeric token like "2.15", "95", "1899"
    if (/^\d+(?:\.\d+)?$/.test(cleanWord)) {
      tokens.push(cleanWord);
      continue;
    }

    // Check split "toista" / "kymmentä" / "sataa" modifiers
    const nextRaw = i + 1 < rawTokens.length ? rawTokens[i + 1].replace(/^[^a-zäöå0-9_.-]+|[^a-zäöå0-9_.-]+$/gi, '') : '';
    const num = parseNumberWord(cleanWord);
    if (num !== null) {
      // Split teen: "viisi toista" -> 15
      if (num >= 1 && num <= 9 && TEEN_SUFFIX_WORDS.has(nextRaw)) {
        tokens.push(String(10 + num));
        i++;
        continue;
      }
      // Split tens: "kahdeksan kymmentä [yhdeksän]" -> 80 or 89
      if (num >= 2 && num <= 9 && TEN_SUFFIX_WORDS.has(nextRaw)) {
        let total = num * 10;
        i++;
        if (i + 1 < rawTokens.length) {
          const thirdClean = rawTokens[i + 1].replace(/^[^a-zäöå0-9_.-]+|[^a-zäöå0-9_.-]+$/gi, '');
          const ones = lookupSingle(thirdClean);
          if (ones !== null && ones >= 1 && ones <= 9) {
            total += ones;
            i++;
          }
        }
        tokens.push(String(total));
        continue;
      }
      // Split hundred: "kaksi sataa [viisitoista]" -> 200 or 215
      if (num >= 1 && num <= 3 && HUNDRED_WORDS.has(nextRaw)) {
        tokens.push(String(num * 100));
        i++;
        continue;
      }
      // Two-word tens + ones: "eighty nine" or "kaksikymmentä viisi"
      if (num >= 20 && num <= 90 && num % 10 === 0 && nextRaw) {
        const nextNum = lookupSingle(nextRaw);
        if (nextNum !== null && nextNum >= 1 && nextNum <= 9) {
          tokens.push(String(num + nextNum));
          i++;
          continue;
        }
      }
      tokens.push(String(num));
      continue;
    }

    tokens.push(cleanWord);
  }

  // Pass 2: combine hundreds with following 1..99 ("200 15" -> "215", "100 ja 89" -> "189")
  const mergedHundreds: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    if (cur === '100' || cur === '200' || cur === '300') {
      const h = Number(cur);
      const next = tokens[i + 1];
      const next2 = tokens[i + 2];
      if (next && /^\d{1,2}$/.test(next) && Number(next) >= 1 && Number(next) <= 99) {
        mergedHundreds.push(String(h + Number(next)));
        i++;
        continue;
      }
      if (next && JOIN_WORDS.has(next) && next2 && /^\d{1,2}$/.test(next2)) {
        mergedHundreds.push(String(h + Number(next2)));
        i += 2;
        continue;
      }
    }
    mergedHundreds.push(cur);
  }

  // Pass 3: context-aware tagging for bare "95" / "98" (spoken as "95", "yhdeksänkymmentäviisi", or "ninety five")
  // Only tag as fuel when NOT in a price/cents position (so "diesel 1,95" and "diesel 1 euro 95 cents" stay 1.95!)
  const withBareFuels = mergedHundreds.map((tok, idx, arr) => {
    if ((tok === '95' || tok === '98') && !isPriceContextAround(arr, idx)) {
      return tok === '95' ? '__FUEL_95E10__' : '__FUEL_98E5__';
    }
    return tok;
  });

  s = withBareFuels.join(' ');

  // Handle "kaksi ja puoli" / "kaksi puoli" / "two and a half" -> "2.50"
  s = s.replace(/\b([1-3])\s*(?:__EUR__\s*)?(?:(?:ja|and)\s+(?:a\s+)?)?__HALF__\b/g, '$1.50');
  s = s.replace(/__HALF__/g, ' ');

  // Handle explicit euro + cent phrases BEFORE stripping currency markers:
  // Guard with (^|[^.\d]) so "2.1 __EUR__" is NEVER rewritten as "2.1.00"!
  // "2 __EUR__ 15 __CENT__" -> "2.15", "2 __EUR__ ja 15 __CENT__" -> "2.15", "2 __EUR__ 5 __CENT__" -> "2.05"
  s = s.replace(
    /(^|[^.\d])([0-3])\s*__EUR__\s*(?:(?:ja|and)\s+)?(\d{1,3})(?:\s*__CENT__)?\b/g,
    (_m, lead: string, eur: string, cents: string) => {
      if (cents.length === 1) return `${lead}${eur}.0${cents}`;
      return `${lead}${eur}.${cents}`;
    }
  );
  // "2 __EUR__ 0 5" -> "2.05", "2 __EUR__ 1 5" -> "2.15"
  s = s.replace(
    /(^|[^.\d])([0-3])\s*__EUR__\s*(?:(?:ja|and)\s+)?(\d)\s+(\d)(?:\s+(\d))?(?:\s*__CENT__)?\b/g,
    (_m, lead: string, eur: string, d1: string, d2: string, d3?: string) => {
      return `${lead}${eur}.${d1}${d2}${d3 ?? ''}`;
    }
  );
  // "2 __EUR__" alone -> "2.00" (ONLY when NOT preceded by a decimal dot or digit!)
  s = s.replace(/(^|[^.\d])([1-3])\s*__EUR__\b/g, '$1$2.00');
  // Strip any leftover currency markers
  s = s.replace(/__(?:EUR|CENT)__/g, ' ');

  // Collapse spaced digits around a dot: "1 . 8 9 9" -> "1.899", "2 . 15" -> "2.15", "2 . 0 5" -> "2.05"
  s = s.replace(/(\d)\s*\.\s*(\d+(?:\s+\d+){0,3})/g, (_m, a: string, rest: string) => {
    return `${a}.${rest.replace(/\s+/g, '')}`;
  });

  // Handle "2 ja 15" / "2 and 15" / "2 ja 5" -> "2.15" / "2.05"
  s = s.replace(
    /(^|[^.\d])([1-3])\s+(?:ja|and)\s+(\d{1,3})\b/g,
    (_m, lead: string, eur: string, cents: string) => {
      if (cents.length === 1) return `${lead}${eur}.0${cents}`;
      return `${lead}${eur}.${cents}`;
    }
  );

  // Join 4 consecutive single-digit tokens like "1 8 9 9" -> "1899"
  s = s.replace(/(^|[^.\d])(\d)\s+(\d)\s+(\d)\s+(\d)\b/g, '$1$2$3$4$5');
  // Join 3 consecutive single-digit tokens ("1 8 9" -> "189", "2 0 5" -> "205")
  s = s.replace(/(^|[^.\d])([1-3])\s+(\d)\s+(\d)\b/g, '$1$2$3$4');
  // Join "euro + two/three-digit cents" spoken without "euroa" ("2 15" -> "2.15", "1 89" -> "1.89", "1 899" -> "1.899")
  s = s.replace(/(^|[^.\d])([1-3])\s+(\d{2,3})\b/g, '$1$2.$3');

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
  } else if (fuel === 'EV' && euros >= 5 && euros <= 150) {
    euros = euros / 100;
  }
  euros = Number(euros.toFixed(3));
  if (euros < LOWEST_PRICE[fuel] || euros > HIGHEST_PRICE) return null;
  return euros;
}

function firstValidPrice(slice: string, fuel: FuelType): number | null {
  const numTokens = slice.match(/\d+(?:\.\d{1,3})?/g) ?? [];
  for (const tok of numTokens) {
    const val = parseCandidatePrice(tok, fuel);
    if (val !== null) return val;
  }
  return null;
}

function lastValidPrice(slice: string, fuel: FuelType): number | null {
  const numTokens = slice.match(/\d+(?:\.\d{1,3})?/g) ?? [];
  for (let i = numTokens.length - 1; i >= 0; i--) {
    const val = parseCandidatePrice(numTokens[i], fuel);
    if (val !== null) return val;
  }
  return null;
}

/**
 * Parses a Finnish or English (including non-native accented or mixed) spoken transcript
 * into valid station fuel prices.
 */
export function parseVoicePrices(
  transcript: string,
  fallbackFuel: FuelType | null = null
): VoiceParseResult {
  const raw = transcript.trim();
  if (!raw) return { prices: {}, matchedFuels: [] };

  // Tag unambiguous fuel keywords BEFORE normalizing spoken digits so "ysi viis" -> 95E10 instead of "9 5"
  let tagged = raw.toLowerCase();
  for (const { pattern, fuel } of SAFE_FUEL_ALIASES) {
    tagged = tagged.replace(pattern, (_m, lead: string) => `${lead} __FUEL_${fuel}__ `);
  }

  const normalized = normalizeSpokenNumbers(tagged);

  const markerRe = /__fuel_(95e10|98e5|diesel|re85|hvo|cng|lpo|ev)__/gi;
  const canonicalFuel: Record<string, FuelType> = {
    '95e10': '95E10',
    '98e5': '98E5',
    diesel: 'diesel',
    re85: 'RE85',
    hvo: 'HVO',
    cng: 'CNG',
    lpo: 'LPO',
    ev: 'EV',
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
    // Pass A: standard fuel-then-price ("diesel 2,15", "ysiviis 1,899 diesel 2,049")
    const afterPrices: Partial<Record<FuelType, number>> = {};
    const afterMatched: FuelType[] = [];
    for (let i = 0; i < markers.length; i++) {
      const current = markers[i];
      const nextStart = i + 1 < markers.length ? markers[i + 1].start : normalized.length;
      const val = firstValidPrice(normalized.slice(current.end, nextStart), current.fuel);
      if (val !== null) {
        afterPrices[current.fuel] = val;
        if (!afterMatched.includes(current.fuel)) afterMatched.push(current.fuel);
      }
    }

    // Pass B: price-then-fuel ("kaksi euroa viisitoista senttiä diesel", "1,899 ysiviis 2,15 diesel")
    // Only consider if there is text before the first marker and Pass A missed at least one marker.
    const beforeLead = normalized.slice(0, markers[0].start);
    if (afterMatched.length < markers.length && /\d/.test(beforeLead)) {
      const beforePrices: Partial<Record<FuelType, number>> = {};
      const beforeMatched: FuelType[] = [];
      for (let i = 0; i < markers.length; i++) {
        const current = markers[i];
        const prevEnd = i > 0 ? markers[i - 1].end : 0;
        const val = lastValidPrice(normalized.slice(prevEnd, current.start), current.fuel);
        if (val !== null) {
          beforePrices[current.fuel] = val;
          if (!beforeMatched.includes(current.fuel)) beforeMatched.push(current.fuel);
        }
      }
      if (beforeMatched.length > afterMatched.length) {
        return { prices: beforePrices, matchedFuels: beforeMatched };
      }
    }

    return { prices: afterPrices, matchedFuels: afterMatched };
  }

  // No explicit fuel label spoken: fill the active fuel row with the first valid price.
  if (fallbackFuel) {
    const val = firstValidPrice(normalized, fallbackFuel);
    if (val !== null) {
      return { prices: { [fallbackFuel]: val }, matchedFuels: [fallbackFuel] };
    }
  }

  return { prices: {}, matchedFuels: [] };
}

/**
 * Evaluates multiple browser STT alternative transcripts and returns the best match:
 * 1. Explicit fuel-name matches ALWAYS beat fallback-only matches (so if alternative #1 mishears
 *    "diesel 2.15" as "these are 2.15" and alternative #2 has "diesel 2.15", diesel wins!).
 * 2. Among candidates in the same tier, more matched fuels win; ties keep earlier / higher-confidence alternatives.
 */
export function parseVoicePricesBest(
  transcripts: ReadonlyArray<string>,
  fallbackFuel: FuelType | null = null
): VoiceBestParseResult {
  let bestExplicit: VoiceBestParseResult | null = null;
  let bestFallback: VoiceBestParseResult | null = null;

  for (const raw of transcripts) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const explicit = parseVoicePrices(trimmed, null);
    if (explicit.matchedFuels.length > 0) {
      if (!bestExplicit || explicit.matchedFuels.length > bestExplicit.matchedFuels.length) {
        bestExplicit = { ...explicit, chosenTranscript: trimmed };
      }
      continue;
    }

    if (fallbackFuel) {
      const fb = parseVoicePrices(trimmed, fallbackFuel);
      if (fb.matchedFuels.length > 0 && !bestFallback) {
        bestFallback = { ...fb, chosenTranscript: trimmed };
      }
    }
  }

  if (bestExplicit) return bestExplicit;
  if (bestFallback) return bestFallback;

  return {
    prices: {},
    matchedFuels: [],
    chosenTranscript: transcripts[0]?.trim() ?? '',
  };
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
