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
  // Finnish 0-9 + colloquial + dialect + inflected + common non-native STT mishearings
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
  ykköne: 1,
  ykkone: 1,
  yhden: 1,
  yhen: 1,
  yhtä: 1,
  yhta: 1,
  kaksi: 2,
  kaks: 2,
  kaa: 2,
  kaxi: 2,
  kakkonen: 2,
  kakkone: 2,
  kahden: 2,
  kahen: 2,
  kahta: 2,
  kolme: 3,
  kolm: 3,
  kol: 3,
  koo: 3,
  kolmonen: 3,
  kolmone: 3,
  kolmen: 3,
  kolmea: 3,
  neljä: 4,
  nelja: 4,
  neliä: 4,
  nelia: 4,
  nel: 4,
  nelonen: 4,
  nelone: 4,
  neljän: 4,
  neljan: 4,
  neljää: 4,
  neljaa: 4,
  viisi: 5,
  viis: 5,
  fiisi: 5,
  vitonen: 5,
  vitone: 5,
  viiden: 5,
  viittä: 5,
  viitta: 5,
  kuusi: 6,
  kuus: 6,
  kusi: 6, // Very common non-native Finnish pronunciation of "kuusi" (short u)
  kutonen: 6,
  kutone: 6,
  kuuden: 6,
  kuutta: 6,
  seitsemän: 7,
  seitseman: 7,
  seittemän: 7,
  seitteman: 7,
  seittemä: 7,
  seittema: 7,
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
  yheksä: 9,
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
  ykone: 1,
  ykonen: 1,
  kaksi: 2,
  kaks: 2,
  kakone: 2,
  kakonen: 2,
  kolme: 3,
  kolmone: 3,
  kolmonen: 3,
  nelja: 4,
  nelia: 4,
  nelone: 4,
  nelonen: 4,
  visi: 5,
  vis: 5,
  fisi: 5,
  vitone: 5,
  vitonen: 5,
  kusi: 6,
  kus: 6,
  kutone: 6,
  kutonen: 6,
  seitseman: 7,
  seiteman: 7,
  seitema: 7,
  seitsaman: 7,
  seiska: 7,
  kahdeksan: 8,
  kaheksan: 8,
  kadeksan: 8,
  kaheksa: 8,
  kasi: 8,
  yhdeksan: 9,
  yheksan: 9,
  ydeksan: 9,
  yheksa: 9,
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

// Full 100..900 Finnish hundred prefixes (needed both for "kaksisataaviisitoista senttiä"
// AND for Finnish 3-digit decimals like "yks pilkku seittemänsataa nelkytysi" -> 1.749)
const HUNDRED_PREFIXES: Array<[string, number]> = [
  ['yhdeksänsataa', 900],
  ['yhdeksansataa', 900],
  ['yheksänsataa', 900],
  ['yheksansataa', 900],
  ['ysisataa', 900],
  ['ysinsataa', 900],
  ['kahdeksansataa', 800],
  ['kaheksansataa', 800],
  ['kadeksansataa', 800],
  ['kasisataa', 800],
  ['kasinsataa', 800],
  ['seitsemänsataa', 700],
  ['seitsemansataa', 700],
  ['seittemänsataa', 700],
  ['seittemansataa', 700],
  ['seiskasataa', 700],
  ['kuusisataa', 600],
  ['kuussataa', 600],
  ['kusisataa', 600],
  ['viisisataa', 500],
  ['viissataa', 500],
  ['neljäsataa', 400],
  ['neljasataa', 400],
  ['nelsataa', 400],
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

const THOUSAND_PREFIXES: Array<[string, number]> = [
  ['kolmetuhatta', 3000],
  ['koltuhatta', 3000],
  ['kaksituhatta', 2000],
  ['kakstuhatta', 2000],
  ['yksituhatta', 1000],
  ['ykstuhatta', 1000],
  ['tuhatta', 1000],
  ['tuhat', 1000],
];

// Spoken colloquial 2-digit Finnish stems ("kasikuus" -> "86", "ysineljä" -> "94", "nollaneljä" -> "04")
const GLUED_DIGIT_PREFIXES: Array<[string, string]> = [
  ['nolla', '0'],
  ['kasi', '8'],
  ['ysi', '9'],
  ['seiska', '7'],
  ['kuus', '6'],
  ['viis', '5'],
  ['neljä', '4'],
  ['nelja', '4'],
  ['kolme', '3'],
  ['kaks', '2'],
  ['yks', '1'],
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
const TEN_SUFFIX_WORDS = new Set([
  'kymmentä',
  'kymmenta',
  'kymment',
  'kymentä',
  'kymenta',
  'kymppiä',
  'kymppia',
  'kyt',
  'kytä',
  'kyta',
]);
const TEEN_SUFFIX_WORDS = new Set(['toista', 'toist', 'tosta']);
const HUNDRED_WORDS = new Set(['sata', 'sataa', 'hundred']);
const THOUSAND_WORDS = new Set(['tuhat', 'tuhatta', 'thousand']);
const JOIN_WORDS = new Set(['ja', 'and']);
const YEAR_CUE_WORDS = new Set(['vuonna', 'vuosi', 'vuodelta', 'vuoden', 'year']);

// Safe English STT homophones only activated when strictly adjacent to decimal/currency/digits
const CONTEXTUAL_STT_DIGIT: Record<string, string> = {
  won: '1',
  too: '2',
  ate: '8',
};

const FOREIGN_CURRENCY_RE = /(?:^|[\s,;.!?])(?:kruunu[a-zäöå]*|kr|sek|nok)(?=$|[\s,;.!?])/i;
const SELF_CORRECTION_RE =
  /(?:^|[\s,;.!?])(?:eiku(?:n|\s+siis)?|ei\s+kun|tai\s+siis|korjaan|tarkoitin|sori|sorry|oops|wait(?:\s+no)?|actually|i\s+mean)(?=$|[\s,;.!?])/gi;

// Unambiguous fuel aliases ordered MOST-SPECIFIC FIRST so compound names like
// "98 bensa", "neste my diesel", "punainen diesel", and "re85 bensa" NEVER split into wrong grades.
const SAFE_FUEL_ALIASES: Array<{ pattern: RegExp; fuel: FuelType }> = [
  {
    pattern:
      /(^|[\s,;.!?:])(?:re\s*-?\s*85|e\s*-?\s*85|eko\s*-?\s*e?\s*85|r\s*e\s*85|är\s*ee\s*85|etanol[a-zäöå]*|bioetanol[a-zäöå]*|ethanol|flexi?\s*fuel|viinabens[a-zäöå]*|(?:re|ee)\s+kasi\s*viis[a-zäöå]*)(?:\s+(?:bens[a-zäöå]*|bensiin[a-zäöå]*|etanol[a-zäöå]*))?(?=$|[\s,;.!?:])/gi,
    fuel: 'RE85',
  },
  {
    pattern:
      /(^|[\s,;.!?:])(?:hvo\s*-?\s*100|hvo|h\s+v\s+o|hoo\s*vee\s*oo|neste\s*(?:my|myy|mai)(?:\s+(?:uusiutuv[a-zäöå]*\s+)?(?:di+e?[sz]el[a-zäöå]*|di+ss?el[a-zäöå]*|d|di))?|(?:my|myy|mai)\s+(?:di+e?[sz]el[a-zäöå]*|di+ss?el[a-zäöå]*|d)\b|mydiesel[a-zäöå]*|myydiesel[a-zäöå]*|(?:uusiutuv[a-zäöå]*|bio|eko|eco|green|vihre[äa][a-zäöå]*)\s*-?\s*(?:di+e?[sz]el[a-zäöå]*|di+ss?el[a-zäöå]*)|uusiutuv[a-zäöå]*|renewable\s*diesel)(?=$|[\s,;.!?:])/gi,
    fuel: 'HVO',
  },
  {
    pattern:
      /(^|[\s,;.!?:])(?:moottori\s*-?\s*poltto\s*-?\s*[öo]ljy[a-zäöå]*|poltto\s*-?\s*[öo]ljy[a-zäöå]*|mp[öo](?::?[a-zäöå]{1,4})?|m\s+p\s+[öo]|[äae]m\s*pee\s*[öo]+|p[öo]l[öo][a-zäöå]*|l[öo]p[öo][a-zäöå]*|puna(?:inen|ista|sta|nen|sen)\s*(?:di+e?[sz]el[a-zäöå]*|di+ss?el[a-zäöå]*)|(?:traktori|farmari)\s*-?\s*(?:di+e?[sz]el[a-zäöå]*|di+ss?el[a-zäöå]*)|lpo|heating\s*oil|fuel\s*oil|red\s*diesel)(?=$|[\s,;.!?:])/gi,
    fuel: 'LPO',
  },
  {
    pattern:
      /(^|[\s,;.!?:])(?:biokaas[a-zäöå]*|maakaas[a-zäöå]*|kaasu[a-zäöå]*|gasum|cng|cbg|lbg|biogas|methane)(?=$|[\s,;.!?:])/gi,
    fuel: 'CNG',
  },
  {
    pattern:
      /(^|[\s,;.!?:])(?:(?:dc|ac|pika|suurteho|perus|s[äa]hk[öo])?\s*-?\s*lataus[a-zäöå]*|fast\s*charg[a-z]*|supercharg[a-z]*|ev(?:\s+charg[a-z]*)?|s[äa]hk[öo][a-zäöå]*|charg(?:ing|er)|electric)(?=$|[\s,;.!?:])/gi,
    fuel: 'EV',
  },
  {
    pattern:
      /(^|[\s,;.!?:])(?:(?:futura\s+)?(?:98\s*-?\s*e\s*-?\s*5|98\s*e(?=$|[\s,;.!?:-])|98(?::[a-zäöå]{1,4})?\s+(?:[bp]ens[a-zäöå]*|bensiin[a-zäöå]*|petrol|gasoline|extra|plus)|98:[a-zäöå]{1,4}|ysikasi[a-zäöå]*(?:\s+(?:[bp]ens[a-zäöå]*|bensiin[a-zäöå]*))?|ysi\s*kasi[a-zäöå]*(?:\s+(?:[bp]ens[a-zäöå]*|bensiin[a-zäöå]*))?|ysikahe?ksa[a-zäöå]*|ysi\s*kahe?ksa[a-zäöå]*)|e\s*-?\s*5|ee\s*viis[a-zäöå]*|v\s*-?\s*power|veepower|premium|super)(?=$|[\s,;.!?:])/gi,
    fuel: '98E5',
  },
  {
    pattern:
      /(^|[\s,;.!?:])(?:(?:futura\s+)?(?:95\s*-?\s*e\s*-?\s*10|95\s*e(?=$|[\s,;.!?:-])|95(?::[a-zäöå]{1,4})?\s+(?:[bp]ens[a-zäöå]*|bensiin[a-zäöå]*|petrol|gasoline|extra|plus)|95:[a-zäöå]{1,4}|ysiviis[a-zäöå]*(?:\s+(?:[bp]ens[a-zäöå]*|bensiin[a-zäöå]*))?|ysi\s*viis[a-zäöå]*(?:\s+(?:[bp]ens[a-zäöå]*|bensiin[a-zäöå]*))?|ysivito[a-zäöå]*|ysi\s*vito[a-zäöå]*)|e\s*-?\s*10|ee\s*kymp[a-zäöå]*|(?:perus|normi|tavallinen\s+)?[bp]ens(?:a[a-zäöå]*|iin[a-zäöå]*)|petrol|gasoline|gas|unleaded|regular)(?=$|[\s,;.!?:])/gi,
    fuel: '95E10',
  },
  {
    pattern:
      /(^|[\s,;.!?:])(?:(?:(?:futura|smart|pro)\s+)?(?:di+e?[sz]el[a-zäöå]*|deisel[a-zäöå]*|diesal[a-zäöå]*|ti+e?[sz]el[a-zäöå]*|di+ss?el[a-zäöå]*|diese[a-zäöå]*|nafta[a-zäöå]*|dee|di(?:\s+plus)?|d(?=$|[\s,;.!?:-])))(?=$|[\s,;.!?:])/gi,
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
 * Parses glued two-digit colloquial Finnish words ("kasikuus" -> "86", "ysineljä" -> "94", "nollaneljä" -> "04"),
 * preserving a leading zero so "kaks pilkku nollaneljä" stays "2.04".
 */
function parseGluedDigitPair(word: string): string | null {
  for (const [prefix, d1] of GLUED_DIGIT_PREFIXES) {
    if (word.startsWith(prefix) && word.length > prefix.length) {
      const rest = word.slice(prefix.length);
      const d2 = lookupSingle(rest);
      if (d2 !== null && d2 >= 0 && d2 <= 9) {
        return `${d1}${d2}`;
      }
    }
  }
  return null;
}

/**
 * Parses a single Finnish or English number word (0..3999), including:
 * - exact singles/teens/tens
 * - Finnish compounds ("kahdeksankymmentäyhdeksän", "kahdeksansataayhdeksänkymmentäyhdeksän", "kaksituhattaneljäkymmentäneljä")
 * - phonetic/accented Finnish forms ("viisitosta", "kusikymmentä", "kadeksantoista", "neliäkymmentä")
 */
function parseNumberWord(rawWord: string): number | null {
  const word = rawWord.toLowerCase();
  if (!word) return null;

  if (word in TEEN_WORDS) return TEEN_WORDS[word];
  if (word in SINGLE_WORDS) return SINGLE_WORDS[word];

  // Compound thousands: "kaksituhattaneljäkymmentäneljä", "tuhatkahdeksansataa..."
  for (const [prefix, tVal] of THOUSAND_PREFIXES) {
    if (word === prefix) return tVal;
    if (word.startsWith(prefix) && word.length > prefix.length) {
      const rest = word.slice(prefix.length).replace(/^-/, '');
      const restVal = parseNumberWord(rest);
      if (restVal !== null && restVal >= 0 && restVal <= 999) {
        return tVal + restVal;
      }
    }
  }

  // Compound hundreds (100..999): "kahdeksansataayhdeksänkymmentäyhdeksän", "seittemänsataanelkytysi"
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

  // Exact tens prefixes + optional ones ("kahdeksankymmentäyhdeksän", "kakskytviis", "seiskakytysi")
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

  // Phonetic skeleton fallback for accented hundreds (100..999): "<1..9>? + sata + [0..99]"
  const hunMatch = skel.match(/^([a-z]*?)sata([a-z]*)$/);
  if (hunMatch) {
    const multStem = hunMatch[1] ? lookupSingle(hunMatch[1]) : 1;
    if (multStem !== null && multStem >= 1 && multStem <= 9) {
      const tail = hunMatch[2];
      if (!tail) return multStem * 100;
      const restVal = parseNumberWord(tail);
      if (restVal !== null && restVal >= 0 && restVal <= 99) {
        return multStem * 100 + restVal;
      }
    }
  }

  // Phonetic skeleton fallback for accented thousands (1000..3999)
  const thouMatch = skel.match(/^([a-z]*?)tuhat[a]?([a-z]*)$/);
  if (thouMatch) {
    const multStem = thouMatch[1] ? lookupSingle(thouMatch[1]) : 1;
    if (multStem !== null && multStem >= 1 && multStem <= 3) {
      const tail = thouMatch[2];
      if (!tail) return multStem * 1000;
      const restVal = parseNumberWord(tail);
      if (restVal !== null && restVal >= 0 && restVal <= 999) {
        return multStem * 1000 + restVal;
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
  return (
    skel === 'sentia' ||
    skel === 'senti' ||
    skel === 'sentin' ||
    skel === 'sentit' ||
    skel === 'cent' ||
    skel === 'cents'
  );
}

function looksLikeFollowingPriceStart(tok: string): boolean {
  return /^[0-3](?:\.\d+)?$/.test(tok) || /^\d{3,4}(?:\.\d)?$/.test(tok);
}

/**
 * Checks whether a numeric/spoken "95" or "98" token at index `i` is acting as a FUEL name
 * (e.g. "95 1,899", "yhdeksänkymmentäviisi 1,95", "95 kaksi euroa ja 98 kaksi kymmenen")
 * rather than part of a price (e.g. "diesel 1,95", "diesel 1 euro 95 cents", "diesel 1.98").
 */
function isPriceContextAround(tokens: string[], idx: number): boolean {
  const prev = idx > 0 ? tokens[idx - 1] : '';
  const prev2 = idx > 1 ? tokens[idx - 2] : '';
  const next = idx + 1 < tokens.length ? tokens[idx + 1] : '';
  const next2 = idx + 2 < tokens.length ? tokens[idx + 2] : '';

  // Immediately followed by cents ("95 senttiä", "98 cents") -> it's cents, NOT a fuel!
  if (next === '__CENT__') return true;

  // "95 kaksi euroa ja 98 kaksi kymmenen" / "95 kaksi ja 98 2,15":
  // when "ja/and" precedes 95/98 AND a fresh price follows 95/98, 95/98 is the NEXT fuel grade!
  if (JOIN_WORDS.has(prev) && (looksLikeFollowingPriceStart(next) || (next === '__EUR__' && looksLikeFollowingPriceStart(next2)))) {
    return false;
  }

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
    // Strip explicit time ranges ("klo 21-06", "21-06") so they never mimic prices
    .replace(/\b(?:klo\.?\s*)?\d{1,2}\s*[-–]\s*\d{1,2}\b/g, ' ')
    // Strip explicit calendar years ("vuonna 2026", "year 2026")
    .replace(/\b(?:vuonna|vuosi|vuodelta|vuoden|year)\s+20[2-3]\d\b/g, ' ')
    // Separate € and compact "2e15" / "2,15e" / "15snt" / "35c"
    .replace(/€/g, ' __EUR__ ')
    .replace(/(^|[\s,;.!?])([0-3])\s*e\s*(\d{1,3})\b/g, '$1$2 __EUR__ $3')
    .replace(/(\d(?:[.,]\d{1,3})?)(?:€|eur|e)(?=$|[\s,;.!?])/gi, '$1 __EUR__ ')
    .replace(/(\d+(?:[.,]\d)?)(?:snt|c)(?=$|[\s,;.!?/])/gi, '$1 __CENT__ ')
    // Clock-time formatting from STT ("2:15" -> "2.15", "1:89" -> "1.89")
    .replace(/\b([0-3]):(\d{2,3})\b/g, '$1.$2')
    // Split hyphens around words/numbers ("95-1,899", "diesel-1,799", "diesel-hinta")
    .replace(/([a-zäöå0-9])-([a-zäöå0-9])/gi, '$1 $2')
    .replace(/[;:/]/g, ' ');

  // Convert tight comma decimals ("1,899", "2,15", "1,89,9") and spaced euro-comma ("1 , 899")
  // WITHOUT ever gluing a list comma after a completed decimal ("1,899, 98: 1,999")!
  s = s
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/(^|[^.\d])([0-3])\s+,\s*(\d{1,3})\b/g, '$1$2.$3')
    .replace(/(^|[^.\d])([0-3]),\s+(\d{1,3})\b/g, (_m, lead: string, eur: string, frac: string) =>
      frac === '95' || frac === '98' ? `${lead}${eur}, ${frac}` : `${lead}${eur}.${frac}`
    );
  // Collapse STT double-dot decimal glitches ("1.89.9" -> "1.899", "1.8.9" -> "1.89")
  s = s.replace(/\b([0-3])\.(\d{1,2})\.(\d{1,2})\b/g, (_m, a: string, b: string, c: string) =>
    `${a}.${(b + c).slice(0, 3)}`
  );

  const rawTokens = s.split(/\s+/).filter(Boolean);
  const tokens: string[] = [];

  // Pass 1: convert words to numbers/markers and reassemble split Finnish compounds
  for (let i = 0; i < rawTokens.length; i++) {
    const rawTok = rawTokens[i];
    if (rawTok.startsWith('__fuel_') || rawTok === '__EUR__' || rawTok === '__CENT__') {
      tokens.push(rawTok);
      continue;
    }

    const cleanWord = rawTok.replace(/^[^a-zäöå0-9_.-]+|[^a-zäöå0-9_.-]+$/gi, '');
    if (!cleanWord) continue;

    if (YEAR_CUE_WORDS.has(cleanWord)) {
      tokens.push(cleanWord);
      continue;
    }

    if (isDecimalWord(cleanWord)) {
      tokens.push('.');
      continue;
    }
    if (isEuroWord(cleanWord)) {
      if (cleanWord === 'e') {
        const prevTok = tokens[tokens.length - 1] ?? '';
        const peekNext =
          i + 1 < rawTokens.length
            ? rawTokens[i + 1].replace(/^[^a-zäöå0-9_.-]+|[^a-zäöå0-9_.-]+$/gi, '')
            : '';
        const nextNumVal = /^\d+$/.test(peekNext) ? Number(peekNext) : parseNumberWord(peekNext);
        const isFuelEPrefix = nextNumVal === 5 || nextNumVal === 10 || nextNumVal === 85;
        // Only treat bare "e" as euro after a price digit 0..3 and NOT before an E5/E10/E85 fuel octane!
        if (isFuelEPrefix || !/^[0-3](?:\.\d+)?$/.test(prevTok)) {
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
        if (!/^\d+(?:\.\d)?$/.test(prevTok)) {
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

    const nextRaw =
      i + 1 < rawTokens.length
        ? rawTokens[i + 1].replace(/^[^a-zäöå0-9_.-]+|[^a-zäöå0-9_.-]+$/gi, '')
        : '';

    // Glued colloquial Finnish two-digit pair ("kasikuus" -> "86", "nollaneljä" -> "04")
    const gluedPair = parseGluedDigitPair(cleanWord);
    if (gluedPair !== null) {
      tokens.push(gluedPair);
      continue;
    }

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
      // Split thousand: "kaksi tuhatta" -> 2000
      if (num >= 1 && num <= 3 && THOUSAND_WORDS.has(nextRaw)) {
        tokens.push(String(num * 1000));
        i++;
        continue;
      }
      // Split hundred (1..9): "kahdeksan sataa" -> 800, "kaksi sataa" -> 200
      if (num >= 1 && num <= 9 && HUNDRED_WORDS.has(nextRaw)) {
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

  // Pass 1b: contextual English STT homophones ("won point eight nine", "too point fifteen", "two o nine", "two point ate nine")
  // Strictly guarded so normal words like "diesel for 2.15" or "gas to 1.89" are NEVER touched!
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : '';
    const next = i + 1 < tokens.length ? tokens[i + 1] : '';
    if (cur === 'o') {
      if ((/^[0-3]$/.test(prev) || prev === '.' || prev === '__EUR__') && /^\d{1,2}$/.test(next)) {
        tokens[i] = '0';
      }
    } else if (cur in CONTEXTUAL_STT_DIGIT) {
      const nextIsPriceGlue = next === '.' || next === '__EUR__' || next === '__CENT__' || /^\d{1,2}$/.test(next);
      const prevIsPriceGlue = prev === '.' || prev === '__EUR__' || /^\d$/.test(prev);
      if (nextIsPriceGlue || prevIsPriceGlue) {
        tokens[i] = CONTEXTUAL_STT_DIGIT[cur];
      }
    }
  }

  // Pass 2a: combine hundreds (100..900) with following 1..99 ("800 99" -> "899", "200 ja 15" -> "215")
  const mergedHundreds: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    if (/^[1-9]00$/.test(cur)) {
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

  // Pass 2b: combine thousands (1000..3000) with following 1..999 ("1000 899" -> "1899", "2000 44" -> "2044")
  const mergedThousands: string[] = [];
  for (let i = 0; i < mergedHundreds.length; i++) {
    const cur = mergedHundreds[i];
    if (cur === '1000' || cur === '2000' || cur === '3000') {
      const t = Number(cur);
      const next = mergedHundreds[i + 1];
      const next2 = mergedHundreds[i + 2];
      if (next && /^\d{1,3}$/.test(next) && Number(next) >= 1 && Number(next) <= 999) {
        mergedThousands.push(String(t + Number(next)));
        i++;
        continue;
      }
      if (next && JOIN_WORDS.has(next) && next2 && /^\d{1,3}$/.test(next2)) {
        mergedThousands.push(String(t + Number(next2)));
        i += 2;
        continue;
      }
    }
    mergedThousands.push(cur);
  }

  // Pass 3: post-normalization fuel tagging for spoken forms like:
  // "e 10" ("e kymmenen"), "e 5" ("e viisi"), "re 85" / "e 85" ("e kahdeksankymmentäviisi"),
  // "9 5" ("yhdeksän viisi" / "nine five"), "9 8" ("yhdeksän kahdeksan" / "nine eight"), and bare "95" / "98".
  const withBareFuels: string[] = [];
  for (let i = 0; i < mergedThousands.length; i++) {
    const tok = mergedThousands[i];
    const next = i + 1 < mergedThousands.length ? mergedThousands[i + 1] : '';
    const next2 = i + 2 < mergedThousands.length ? mergedThousands[i + 2] : '';

    if ((tok === 'e' || tok === 'ee') && next === '10') {
      withBareFuels.push('__FUEL_95E10__');
      i++;
      continue;
    }
    if ((tok === 'e' || tok === 'ee') && next === '5') {
      withBareFuels.push('__FUEL_98E5__');
      i++;
      continue;
    }
    if ((tok === 're' || tok === 'e' || tok === 'ee' || tok === 'eko') && next === '85') {
      withBareFuels.push('__FUEL_RE85__');
      i++;
      continue;
    }
    if (
      tok === '9' &&
      (next === '5' || next === '8') &&
      !isPriceContextAround(mergedThousands, i) &&
      looksLikeFollowingPriceStart(next2)
    ) {
      withBareFuels.push(next === '5' ? '__FUEL_95E10__' : '__FUEL_98E5__');
      i++;
      continue;
    }
    if ((tok === '95' || tok === '98') && !isPriceContextAround(mergedThousands, i)) {
      withBareFuels.push(tok === '95' ? '__FUEL_95E10__' : '__FUEL_98E5__');
      continue;
    }
    withBareFuels.push(tok);
  }

  s = withBareFuels.join(' ');

  // Handle "kaksi ja puoli" / "kaksi puoli" / "two and a half" / "2 euroa ja puoli" -> "2.50"
  s = s.replace(/\b([1-3])\s*(?:__EUR__\s*)?(?:(?:ja|and)\s+(?:a\s+)?)?__HALF__\b/g, '$1.50');
  s = s.replace(/__HALF__/g, ' ');

  // Handle explicit euro + cent phrases BEFORE stripping currency markers:
  // IMPORTANT: Match multi-token cent sequences FIRST so "2 __EUR__ 0 5" -> "2.05",
  // "2 __EUR__ 1 5" -> "2.15", "1 __EUR__ 8 9 9" -> "1.899", "1 __EUR__ 92 4" -> "1.924",
  // and "1 __EUR__ 89.9 __CENT__" -> "1.899" are NEVER prematurely truncated to single digits!
  s = s.replace(
    /(^|[^.\d])([0-3])\s*__EUR__\s*(?:(?:ja|and)\s+)?(\d{2})\.(\d)(?:\s*__CENT__)?\b/g,
    '$1$2.$3$4'
  );
  s = s.replace(
    /(^|[^.\d])([0-3])\s*__EUR__\s*(?:(?:ja|and)\s+)?(\d{2})\s+(\d)(?:\s*__CENT__)?\b/g,
    '$1$2.$3$4'
  );
  s = s.replace(
    /(^|[^.\d])([0-3])\s*__EUR__\s*(?:(?:ja|and)\s+)?(\d)\s+(\d)(?:\s+(\d))?(?:\s*__CENT__)?\b/g,
    (_m, lead: string, eur: string, d1: string, d2: string, d3?: string) => {
      return `${lead}${eur}.${d1}${d2}${d3 ?? ''}`;
    }
  );
  s = s.replace(
    /(^|[^.\d])([0-3])\s*__EUR__\s*(?:(?:ja|and)\s+)?(\d{1,3})(?:\s*__CENT__)?\b/g,
    (_m, lead: string, eur: string, cents: string) => {
      if (cents.length === 1) return `${lead}${eur}.0${cents}`;
      return `${lead}${eur}.${cents}`;
    }
  );
  // "2 __EUR__" alone -> "2.00" (ONLY when NOT preceded by a decimal dot or digit!)
  s = s.replace(/(^|[^.\d])([1-3])\s*__EUR__\b/g, '$1$2.00');
  // Strip any leftover currency markers
  s = s.replace(/__(?:EUR|CENT)__/g, ' ');

  // Handle "1 89 . 9" ("one eighty nine point nine") BEFORE general dot collapse -> "1.899"
  s = s.replace(/(^|[^.\d])([0-3])\s+(\d{2})\s*\.\s*(\d)\b/g, '$1$2.$3$4');

  // Collapse spaced digits around a dot: "1 . 8 9 9" -> "1.899", "2 . 15" -> "2.15", "2 . 04" -> "2.04"
  s = s.replace(/(\d)\s*\.\s*(\d+(?:\s+\d+){0,3})/g, (_m, a: string, rest: string) => {
    return `${a}.${rest.replace(/\s+/g, '')}`;
  });

  // Handle STT-split trailing decimal digit(s): "1.89 9" -> "1.899", "1.8 99" -> "1.899", "2.0 5" -> "2.05"
  // Guarded with (?!\.) so we never steal the integer part of a following decimal price like "1.89 2.05"
  s = s.replace(/\b([0-3]\.\d{1,2})\s+(\d{1,2})(?!\.\d|\d)\b/g, (_m, head: string, tail: string) => {
    const fracLen = head.length - head.indexOf('.') - 1;
    if (fracLen + tail.length <= 3) return `${head}${tail}`;
    return `${head} ${tail}`;
  });

  // Handle "1 79 ja/and 9" ("one seventy nine and nine") -> "1.799"
  s = s.replace(/(^|[^.\d])([1-3])\s+(\d{2})\s+(?:ja|and)\s+(\d)\b/g, '$1$2.$3$4');

  // Handle "2 ja 15" / "2 and 15" / "2 ja 5" -> "2.15" / "2.05"
  s = s.replace(
    /(^|[^.\d])([1-3])\s+(?:ja|and)\s+(\d{1,3})\b/g,
    (_m, lead: string, eur: string, cents: string) => {
      if (cents.length === 1) return `${lead}${eur}.0${cents}`;
      return `${lead}${eur}.${cents}`;
    }
  );

  // Join 4 consecutive single-digit tokens like "1 8 9 9" -> "1.899", "0 3 5 0" -> "0.350"
  s = s.replace(/(^|[^.\d])([0-3])\s+(\d)\s+(\d)\s+(\d)\b/g, '$1$2.$3$4$5');
  // Join 3 consecutive single-digit tokens ("1 8 9" -> "1.89", "2 0 5" -> "2.05", "0 3 5" -> "0.35")
  s = s.replace(/(^|[^.\d])([0-3])\s+(\d)\s+(\d)\b/g, '$1$2.$3$4');
  // Join "euro + two-digit cents + 1/10th cent" ("1 89 9" -> "1.899")
  s = s.replace(/(^|[^.\d])([0-3])\s+(\d{2})\s+(\d)(?!\.\d|\d)\b/g, '$1$2.$3$4');
  // Join "euro + one-digit tenth + two-digit hundredths" ("1 8 99" -> "1.899")
  s = s.replace(/(^|[^.\d])([0-3])\s+(\d)\s+(\d{2})(?!\.\d|\d)\b/g, '$1$2.$3$4');
  // Join "euro + two/three-digit cents" spoken without "euroa" ("2 15" -> "2.15", "1 899" -> "1.899", "0 35" -> "0.35")
  s = s.replace(/(^|[^.\d])([0-3])\s+(\d{2,3})(?!\.\d|\d)\b/g, '$1$2.$3');
  // Join English two-pair 4-digit prices ("18 99" -> "1.899", "19 99" -> "1.999", "20 15" -> "2.015")
  s = s.replace(/(^|[^.\d])([1-3]\d)\s+(\d{2})(?!\.\d|\d)\b/g, '$1$2$3');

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

/** Picks the first valid price in a slice, honoring any driver self-correction cue ("eiku", "sorry", "wait no"). */
function firstValidPrice(slice: string, fuel: FuelType): number | null {
  SELF_CORRECTION_RE.lastIndex = 0;
  let lastCorrectionEnd = -1;
  let cm: RegExpExecArray | null;
  while ((cm = SELF_CORRECTION_RE.exec(slice)) !== null) {
    lastCorrectionEnd = cm.index + cm[0].length;
  }
  if (lastCorrectionEnd >= 0) {
    const afterCorrection = slice.slice(lastCorrectionEnd);
    const correctedTokens = afterCorrection.match(/\d+(?:\.\d{1,3})?/g) ?? [];
    for (const tok of correctedTokens) {
      const val = parseCandidatePrice(tok, fuel);
      if (val !== null) return val;
    }
  }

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
 * Parses a Finnish or English (including non-native accented, dialectal, or mixed) spoken transcript
 * into valid station fuel prices.
 */
export function parseVoicePrices(
  transcript: string,
  fallbackFuel: FuelType | null = null
): VoiceParseResult {
  const raw = transcript.trim();
  if (!raw) return { prices: {}, matchedFuels: [] };

  // Reject explicit foreign-currency (SEK/NOK) utterances when no euro marker is present
  if (FOREIGN_CURRENCY_RE.test(raw) && !/(?:€|\beuro|\beur\b)/i.test(raw)) {
    return { prices: {}, matchedFuels: [] };
  }

  // Tag unambiguous fuel keywords BEFORE normalizing spoken digits so "ysi viis" -> 95E10 instead of "9 5"
  // Pre-normalize word-level hyphens for hyphenated Finnish compounds like "95-bensa" or "diesel-hinta"
  // while keeping "v-power", "re-85", "e-85", "e-10", "e-5" intact inside SAFE_FUEL_ALIASES.
  let tagged = raw
    .toLowerCase()
    .replace(/\b(95|98)-(bensa|bensiini|petrol|gasoline|extra|plus|\d)/gi, '$1 $2')
    .replace(/\b(di+e?[sz]el[a-zäöå]*)-([a-zäöå0-9])/gi, '$1 $2');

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
 * Evaluates multiple browser/native STT alternative transcripts and returns the best match:
 * 1. Explicit fuel-name matches ALWAYS beat fallback-only matches (so if alternative #1 mishears
 *    "diesel 2.15" as "these are 2.15" and alternative #2 has "diesel 2.15", diesel wins!).
 * 2. Among candidates in the same tier, more matched fuels win; ties prefer higher decimal precision
 *    (e.g. 1.899 over truncated 1.89) and earlier / higher-confidence alternatives.
 */
export function parseVoicePricesBest(
  transcripts: ReadonlyArray<string>,
  fallbackFuel: FuelType | null = null
): VoiceBestParseResult {
  const precisionScore = (prices: Partial<Record<FuelType, number>>): number => {
    let score = 0;
    for (const v of Object.values(prices)) {
      if (v === undefined) continue;
      const millicents = Math.round(v * 1000) % 10;
      if (millicents !== 0) score += 1;
    }
    return score;
  };

  let bestExplicit: VoiceBestParseResult | null = null;
  let bestFallback: VoiceBestParseResult | null = null;

  for (const raw of transcripts) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const explicit = parseVoicePrices(trimmed, null);
    if (explicit.matchedFuels.length > 0) {
      if (
        !bestExplicit ||
        explicit.matchedFuels.length > bestExplicit.matchedFuels.length ||
        (explicit.matchedFuels.length === bestExplicit.matchedFuels.length &&
          precisionScore(explicit.prices) > precisionScore(bestExplicit.prices))
      ) {
        bestExplicit = { ...explicit, chosenTranscript: trimmed };
      }
      continue;
    }

    if (fallbackFuel) {
      const fb = parseVoicePrices(trimmed, fallbackFuel);
      if (
        fb.matchedFuels.length > 0 &&
        (!bestFallback || precisionScore(fb.prices) > precisionScore(bestFallback.prices))
      ) {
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

/**
 * Joins two consecutive SpeechRecognition segments while deduplicating Android Chrome's
 * infamous cumulative prefix repeats and trailing word-overlap echoes.
 */
export function appendSpeechSegment(prev: string, next: string): string {
  const a = prev.trim();
  const b = next.trim();
  if (!a) return b;
  if (!b) return a;
  const aLow = a.toLowerCase();
  const bLow = b.toLowerCase();
  if (bLow === aLow || bLow.startsWith(aLow)) return b;
  if (aLow.endsWith(bLow)) return a;

  const aWords = a.split(/\s+/);
  const bWords = b.split(/\s+/);
  const maxOverlap = Math.min(aWords.length, bWords.length, 4);
  for (let k = maxOverlap; k >= 1; k--) {
    const tail = aWords.slice(-k).join(' ').toLowerCase();
    const head = bWords.slice(0, k).join(' ').toLowerCase();
    if (tail === head) {
      return [...aWords, ...bWords.slice(k)].join(' ');
    }
  }
  return `${a} ${b}`;
}

/**
 * Extracts a clean combined transcript and ranked multi-alternative candidate list from a
 * Web Speech API `SpeechRecognitionResultList` (handling Android Chrome duplicates cleanly).
 */
export function collectSpeechCandidates(
  results: BrowserSpeechRecognitionEvent['results']
): { combinedTop: string; candidates: string[]; allFinal: boolean } {
  let combinedTop = '';
  const segmentTops: string[] = [];
  let allFinal = results.length > 0;

  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    if (!res.isFinal) allFinal = false;
    const seg = res[0]?.transcript?.trim() ?? '';
    if (!seg) continue;
    combinedTop = appendSpeechSegment(combinedTop, seg);
    segmentTops.push(seg);
  }

  const candidates: string[] = [];
  const pushUnique = (txt: string) => {
    const t = txt.trim();
    if (t && !candidates.includes(t)) candidates.push(t);
  };

  pushUnique(combinedTop);

  if (results.length > 0) {
    const lastIdx = results.length - 1;
    const lastRes = results[lastIdx];
    let prefixBeforeLast = '';
    for (let i = 0; i < lastIdx; i++) {
      const seg = results[i][0]?.transcript?.trim() ?? '';
      if (seg) prefixBeforeLast = appendSpeechSegment(prefixBeforeLast, seg);
    }
    for (let alt = 0; alt < lastRes.length; alt++) {
      const altText = lastRes[alt]?.transcript?.trim() ?? '';
      if (!altText) continue;
      if (prefixBeforeLast) {
        pushUnique(appendSpeechSegment(prefixBeforeLast, altText));
      }
      pushUnique(altText);
    }
  }

  return { combinedTop, candidates, allFinal };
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

/** Native Android bridge exposed by `MainActivity.kt` inside the BensaTutka Android app. */
export interface AndroidVoiceBridge {
  isAvailable?: () => boolean;
  startListening: (langTag: string) => void;
  stopListening?: () => void;
}

type SpeechCtor = new () => BrowserSpeechRecognition;

export function getAndroidVoiceBridge(): AndroidVoiceBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { BensaTutkaAndroidVoice?: AndroidVoiceBridge };
  const bridge = w.BensaTutkaAndroidVoice;
  if (!bridge || typeof bridge.startListening !== 'function') return null;
  if (typeof bridge.isAvailable === 'function' && !bridge.isAvailable()) return null;
  return bridge;
}

export function getSpeechRecognitionCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isVoiceRecognitionSupported(): boolean {
  return getAndroidVoiceBridge() !== null || getSpeechRecognitionCtor() !== null;
}
