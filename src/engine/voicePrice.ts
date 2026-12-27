import { HIGHEST_PRICE, LOWEST_PRICE } from './fuelMath';
import type { FuelType } from '../types/fuel';

export interface VoiceParseResult {
  prices: Partial<Record<FuelType, number>>;
  matchedFuels: FuelType[];
}

const WORD_DIGITS: Record<string, string> = {
  // Finnish spoken & standard digits
  nolla: '0',
  yksi: '1',
  yks: '1',
  yy: '1',
  kaksi: '2',
  kaks: '2',
  kaa: '2',
  kolme: '3',
  kol: '3',
  koo: '3',
  neljä: '4',
  nelja: '4',
  nel: '4',
  viisi: '5',
  viis: '5',
  kuusi: '6',
  kuus: '6',
  seitsemän: '7',
  seitseman: '7',
  seittemän: '7',
  seitteman: '7',
  seiska: '7',
  kahdeksan: '8',
  kasi: '8',
  kaksi_unused: '2',
  yhdeksän: '9',
  yhdeksan: '9',
  ysi: '9',
  // English digits
  zero: '0',
  oh: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
};

const FUEL_ALIASES: Array<{ pattern: RegExp; fuel: FuelType }> = [
  { pattern: /\b(?:re\s*85|re85|e\s*85|e85|etanoli|bioetanoli|re\s+kasi\s+viis)\b/gi, fuel: 'RE85' },
  { pattern: /\b(?:hvo\s*100|hvo|biodiesel|biodiiseli|neste\s*my|my\s*diesel|uusiutuva\s*diesel)\b/gi, fuel: 'HVO' },
  { pattern: /\b(?:biokaasu|maakaasu|kaasu|cng|cbg|biogas)\b/gi, fuel: 'CNG' },
  { pattern: /\b(?:polttoöljy|polttooljy|moottoripolttoöljy|pölö|lpo|heating\s*oil)\b/gi, fuel: 'LPO' },
  { pattern: /\b(?:98\s*e\s*5|98e5|ysikasi|ysi\s*kasi|e\s*5|98)\b/gi, fuel: '98E5' },
  { pattern: /\b(?:95\s*e\s*10|95e10|ysiviis|ysi\s*viis|e\s*10|bensa|bensiini|95)\b/gi, fuel: '95E10' },
  { pattern: /\b(?:diesel|diiseli|diisseli|diisel|nafta)\b/gi, fuel: 'diesel' },
];

/** Normalizes Finnish/English spoken numbers into decimal digit strings. */
function normalizeSpokenNumbers(raw: string): string {
  let s = raw
    .toLowerCase()
    .replace(/[;:/]/g, ' ')
    .replace(/\b(?:pilkku|piste|point|dot|comma)\b/gi, '.')
    .replace(/\b(?:euroa|euro|eur|senttiä|senttia|cents?)\b/gi, ' ');

  // Replace standalone digit words (Unicode-aware boundaries so Finnish ä/ö words match)
  s = s.replace(/(?<![\p{L}\p{N}_])[\p{L}]+(?![\p{L}\p{N}_])/gu, (word) => WORD_DIGITS[word] ?? word);

  // Convert comma decimals ("1,899") to dot decimals ("1.899")
  s = s.replace(/(\d),(\d)/g, '$1.$2');

  // Collapse spaced single digits like "1 . 8 9 9" or "1 8 9 9"
  // First join digits immediately around a dot: "1 . 8 9 9" -> "1.899"
  s = s.replace(/(\d)\s*\.\s*(\d(?:\s+\d){0,3})/g, (_m, a: string, rest: string) => {
    return `${a}.${rest.replace(/\s+/g, '')}`;
  });

  // Join 4 consecutive single-digit tokens like "1 8 9 9" -> "1899"
  s = s.replace(/\b(\d)\s+(\d)\s+(\d)\s+(\d)\b/g, '$1$2$3$4');
  // Join 3 consecutive single-digit tokens after a decimal-like start ("1 8 9" -> "189")
  s = s.replace(/\b([1-3])\s+(\d)\s+(\d)\b/g, '$1$2$3');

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
 * Example: "ysiviis yks pilkku kasi ysi ysi, diesel kaks nolla neljä ysi"
 * -> { prices: { '95E10': 1.899, diesel: 2.049 }, matchedFuels: ['95E10', 'diesel'] }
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
    0: { transcript: string };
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
