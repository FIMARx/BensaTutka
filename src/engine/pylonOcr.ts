import type { FuelType, StationBrand } from '../types/fuel';
import { canReadCanvas } from './canvasTrust';
import { HIGHEST_PRICE, LOWEST_PRICE } from './fuelMath';
import { withTimeout } from './withTimeout';

export interface PylonOcrResult {
  prices: Partial<Record<FuelType, number>>;
  confidence: number; // 0..100
  detectedBrand?: StationBrand;
  rawText: string;
  passUsed: 'standard' | 'led_inverted';
}

export interface OcrProgressUpdate {
  stage: 'loading' | 'preprocessing' | 'recognizing' | 'retrying_led';
  progress: number; // 0..100
}

const FUEL_LABEL_PATTERNS: Array<{ fuel: FuelType; re: RegExp }> = [
  { fuel: 'RE85', re: /\b(?:r?e\s*[8b][5s]+|eko\s*e?\s*[8b][5s]+|bio\s*85|flexfuel)\b/i },
  { fuel: 'HVO', re: /\b(?:neste\s*my|my\s*d[1il]esel|hvo\s*100|hvo|biod[1il]esel|uusiutuva)\b/i },
  { fuel: 'CNG', re: /\b(?:b[1il]okaasu|cng|cbg|kaasu|gasum)\b/i },
  { fuel: 'LPO', re: /\b(?:mp[öo]|poltto[öo]ljy|moottoripoltto[öo]ljy|lpo)\b/i },
  { fuel: '98E5', re: /\b(?:98\s*e?\s*[5s]+|98\s*e|e\s*5|futura\s*98|smart\s*98|v-?power|98)\b/i },
  {
    fuel: '95E10',
    re: /\b(?:95\s*e?\s*[1il][0o]+|95\s*e|e\s*[1il][0o]|futura\s*95|smart\s*95|bensiini\s*95|95)\b/i,
  },
  {
    fuel: 'diesel',
    re: /\b(?:pro\s*d[1il]esel|futura\s*d(?:[1il]esel)?|smart\s*d(?:[1il]esel)?|d[1il]esel|d[1il]es|di|d)\b/i,
  },
];

function detectBrandFromText(text: string): StationBrand | undefined {
  const lower = text.toLowerCase();
  if (lower.includes('neste') && lower.includes('express')) return 'Neste Express';
  if (lower.includes('neste')) return 'Neste';
  if (/\bst\s*1\b/.test(lower)) return 'St1';
  if (/\babc\b/.test(lower)) return 'ABC';
  if (/\bseo\b/.test(lower)) return 'SEO';
  return undefined;
}

/** A price outside this range is a misreading, and the server would warn the driver for it. */
function isPlausibleFuelPrice(val: number, fuel: FuelType = 'RE85'): boolean {
  return val >= LOWEST_PRICE[fuel] && val <= HIGHEST_PRICE;
}

function normalizePriceToken(token: string): string {
  // Normalize common OCR letter-for-digit errors inside numeric price tokens
  return token
    .replace(/[lI|!]/g, '1')
    .replace(/[oODQ]/g, '0')
    .replace(/[S$]/g, '5')
    .replace(/B/g, '8')
    .replace(/\s+/g, '');
}

/**
 * Extracts plausible Finnish €/L fuel prices (e.g. 1.749, 1,839, 1749 -> 1.749) from a single OCR line.
 */
export function extractPricesFromLine(
  line: string,
  fuelHint?: FuelType,
  allowNoDecimal = false
): number[] {
  const found: number[] = [];

  // Strip grade tokens like 95E10 / 98E5 / 98ES5 / RE85 so grade numbers are never confused with prices
  const cleaned = line
    .replace(/\b(?:95\s*e?\s*[1il][0o]+|98\s*e?\s*[5s]+|r?e\s*[8b][5s]+|eko\s*e?\s*[8b][5s]+|e\s*[1il][0o]|e\s*[5s]+)\b/gi, ' ')
    .replace(/\b(?:95|98)\b/g, ' ');

  // 1. Explicit 3-decimal pattern: 1.749, 1,839, l.759, 1 . 749, 1:749
  const explicit3 = /([0-3lI|])[\s]*[.,:;][\s]*([0-9lI|oODQS$B]{3})(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = explicit3.exec(cleaned)) !== null) {
    const fixed = `${normalizePriceToken(m[1])}.${normalizePriceToken(m[2])}`;
    const val = Number.parseFloat(fixed);
    if (Number.isFinite(val) && isPlausibleFuelPrice(val, fuelHint)) {
      found.push(Number(val.toFixed(3)));
    }
  }
  if (found.length > 0) return found;

  // 2. Explicit 2-decimal pattern: 1.75 or 1,84 -> 1.750
  const explicit2 = /([0-3lI|])[\s]*[.,][\s]*([0-9lI|oODQS$B]{2})(?!\d)/g;
  while ((m = explicit2.exec(cleaned)) !== null) {
    const fixed = `${normalizePriceToken(m[1])}.${normalizePriceToken(m[2])}`;
    const val = Number.parseFloat(fixed);
    if (Number.isFinite(val) && isPlausibleFuelPrice(val, fuelHint)) {
      found.push(Number(val.toFixed(3)));
    }
  }
  if (found.length > 0) return found;

  // 3. Missing-decimal 4-digit LED pattern (e.g. "1749" or "1 749" -> 1.749)
  if (allowNoDecimal || fuelHint) {
    const fourDigit = /\b([12lI|])\s*([0-9oODQS$B]{3})\b/g;
    while ((m = fourDigit.exec(cleaned)) !== null) {
      const digits = `${normalizePriceToken(m[1])}${normalizePriceToken(m[2])}`;
      if (!/^\d{4}$/.test(digits)) continue;
      const intVal = Number.parseInt(digits, 10);
      // Avoid interpreting years like 2024..2029 unless fuelHint explicitly expects it
      if (intVal >= 2020 && intVal <= 2035 && !fuelHint) continue;
      const val = intVal / 1000;
      if (isPlausibleFuelPrice(val, fuelHint)) {
        found.push(Number(val.toFixed(3)));
      }
    }
  }

  return found;
}

function detectFuelLabelOnLine(line: string): FuelType | null {
  for (const { fuel, re } of FUEL_LABEL_PATTERNS) {
    if (re.test(line)) return fuel;
  }
  return null;
}

/**
 * Parses messy raw OCR text from Finnish gas station pylons into structured FuelType prices.
 * Supports same-line pairs ("95E10 1.749"), split-line pairs ("95E10\n1.749"),
 * Finnish commas, missing LED decimals ("1749"), and unlabeled cropped 3-row pylons.
 */
export function parseFinnishPylonText(
  rawText: string,
  confidence = 80,
  passUsed: 'standard' | 'led_inverted' = 'standard'
): PylonOcrResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const prices: Partial<Record<FuelType, number>> = {};
  const unlabeledPrices: number[] = [];
  let pendingLabel: FuelType | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const label = detectFuelLabelOnLine(line);
    const sameLinePrices = extractPricesFromLine(line, label ?? pendingLabel ?? undefined, Boolean(label));

    if (label && sameLinePrices.length > 0) {
      if (prices[label] === undefined) {
        prices[label] = sameLinePrices[0];
      }
      pendingLabel = null;
      continue;
    }

    if (label && sameLinePrices.length === 0) {
      // Label on its own line (common on vertical pylons: "95E10" followed by "1.749")
      pendingLabel = label;
      continue;
    }

    if (!label && sameLinePrices.length > 0) {
      if (pendingLabel && prices[pendingLabel] === undefined) {
        prices[pendingLabel] = sameLinePrices[0];
        pendingLabel = null;
      } else {
        unlabeledPrices.push(...sameLinePrices);
      }
      continue;
    }

    // Also allow pure 4-digit line directly beneath a pending fuel label
    if (!label && pendingLabel) {
      const noDec = extractPricesFromLine(line, pendingLabel, true);
      if (noDec.length > 0 && prices[pendingLabel] === undefined) {
        prices[pendingLabel] = noDec[0];
        pendingLabel = null;
      }
    }
  }

  // Fallback for tightly cropped photos showing ONLY the stacked Finnish pylon numbers (no labels)
  if (Object.keys(prices).length === 0 && unlabeledPrices.length > 0) {
    const unique = unlabeledPrices.slice(0, 4);
    const standardOrder: FuelType[] = ['95E10', '98E5', 'diesel', 'RE85'];
    unique.forEach((p, idx) => {
      const targetFuel = p < LOWEST_PRICE['95E10'] ? 'RE85' : standardOrder[idx];
      if (targetFuel && prices[targetFuel] === undefined) {
        prices[targetFuel] = p;
      }
    });
  }

  return {
    prices,
    confidence: Math.round(Math.max(0, Math.min(100, confidence))),
    detectedBrand: detectBrandFromText(rawText),
    rawText: rawText.trim(),
    passUsed,
  };
}

/**
 * Preprocesses a photo into a contrast-enhanced grayscale canvas (and optional inverted LED canvas)
 * so Tesseract reads both daytime boards and glowing dark-background LED pylons accurately.
 */
async function buildPreprocessedCanvases(
  photo: Blob
): Promise<{ standardCanvas: HTMLCanvasElement; invertedLedCanvas: HTMLCanvasElement }> {
  const url = URL.createObjectURL(photo);
  const drawable = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image'));
    el.src = url;
  }).finally(() => URL.revokeObjectURL(url));
  const srcWidth = drawable.naturalWidth;
  const srcHeight = drawable.naturalHeight;

  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight, 1));
  const w = Math.max(1, Math.round(srcWidth * scale));
  const h = Math.max(1, Math.round(srcHeight * scale));

  const standardCanvas = document.createElement('canvas');
  standardCanvas.width = w;
  standardCanvas.height = h;
  const sCtx = standardCanvas.getContext('2d', { willReadFrequently: true })!;
  sCtx.drawImage(drawable, 0, 0, w, h);

  const invertedLedCanvas = document.createElement('canvas');
  invertedLedCanvas.width = w;
  invertedLedCanvas.height = h;
  const iCtx = invertedLedCanvas.getContext('2d', { willReadFrequently: true })!;
  iCtx.drawImage(drawable, 0, 0, w, h);

  // Pass 1: clean high-contrast grayscale
  const stdData = sCtx.getImageData(0, 0, w, h);
  const d1 = stdData.data;
  for (let i = 0; i < d1.length; i += 4) {
    const gray = 0.299 * d1[i] + 0.587 * d1[i + 1] + 0.114 * d1[i + 2];
    const boosted = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 128));
    d1[i] = boosted;
    d1[i + 1] = boosted;
    d1[i + 2] = boosted;
  }
  sCtx.putImageData(stdData, 0, 0);

  // Pass 2: inverted high-contrast pass for glowing LED digits on dark pylons
  const invData = iCtx.getImageData(0, 0, w, h);
  const d2 = invData.data;
  for (let i = 0; i < d2.length; i += 4) {
    // Use max channel so bright red/amber/green LED digits stand out strongly against dark pylon metal
    const bright = Math.max(d2[i], d2[i + 1], d2[i + 2]);
    const inv = 255 - bright;
    const sharp = inv < 115 ? Math.max(0, inv * 0.45) : Math.min(255, 210 + (inv - 115) * 0.5);
    d2[i] = sharp;
    d2[i + 1] = sharp;
    d2[i + 2] = sharp;
  }
  iCtx.putImageData(invData, 0, 0);

  return { standardCanvas, invertedLedCanvas };
}

type TesseractWorker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;
let cachedWorkerPromise: Promise<TesseractWorker> | null = null;
let activeProgressCallback: ((update: OcrProgressUpdate) => void) | null = null;

/** Thrown when the reader itself, a download of several megabytes, does not start. */
export class PhotoReaderUnavailableError extends Error {}

const READER_START_LIMIT_MS = 90_000;

async function startOcrWorker(): Promise<TesseractWorker> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      activeProgressCallback?.({
        stage: m.status === 'recognizing text' ? 'recognizing' : 'loading',
        progress: Math.round((m.progress || 0) * 100),
      });
    },
  });
  await worker.setParameters({
    tessedit_char_whitelist: '0123456789.,ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz -/',
  });
  return worker;
}

function getOcrWorker(): Promise<TesseractWorker> {
  if (!cachedWorkerPromise) {
    const starting = startOcrWorker();
    cachedWorkerPromise = withTimeout(starting, READER_START_LIMIT_MS).catch((cause: unknown) => {
      cachedWorkerPromise = null;
      // One that starts too late would only take memory
      void starting.then((worker) => worker.terminate()).catch(() => {});
      throw new PhotoReaderUnavailableError('The photo reader did not start', { cause });
    });
  }
  return cachedWorkerPromise;
}

/**
 * Reads the prices from a photo with Tesseract, in the browser: the photo is not sent anywhere.
 * Tries a second pass with inverted colours, for glowing LED signs, if the first one finds fewer
 * than 2 prices.
 */
export async function scanPylonImageWithOcr(
  photo: Blob,
  onProgress: (update: OcrProgressUpdate) => void
): Promise<PylonOcrResult> {
  onProgress({ stage: 'preprocessing', progress: 10 });
  // A browser that hides canvas contents would give the reader noise. There it gets the photo itself.
  const canvases = canReadCanvas() ? await buildPreprocessedCanvases(photo) : null;

  activeProgressCallback = onProgress;
  try {
    const worker = await getOcrWorker();

    const first = await worker.recognize(canvases?.standardCanvas ?? photo);
    const parsedFirst = parseFinnishPylonText(
      first.data.text ?? '',
      first.data.confidence ?? 0,
      'standard'
    );

    if (!canvases || Object.keys(parsedFirst.prices).length >= 2) {
      return parsedFirst;
    }

    // Dark-background glowing LED pylon fallback pass
    onProgress({ stage: 'retrying_led', progress: 50 });
    const second = await worker.recognize(canvases.invertedLedCanvas);
    const parsedSecond = parseFinnishPylonText(
      second.data.text ?? '',
      second.data.confidence ?? 0,
      'led_inverted'
    );

    const firstCount = Object.keys(parsedFirst.prices).length;
    const secondCount = Object.keys(parsedSecond.prices).length;
    if (secondCount > firstCount) {
      return parsedSecond;
    }
    // Merge unique hits from both passes if complementary
    if (firstCount > 0 && secondCount > 0) {
      return {
        prices: { ...parsedSecond.prices, ...parsedFirst.prices },
        confidence: Math.max(parsedFirst.confidence, parsedSecond.confidence),
        detectedBrand: parsedFirst.detectedBrand ?? parsedSecond.detectedBrand,
        rawText: `${parsedFirst.rawText}\n---\n${parsedSecond.rawText}`,
        passUsed: 'standard',
      };
    }

    return secondCount > 0 ? parsedSecond : parsedFirst;
  } finally {
    // A newer photo may be waiting for the same reader
    if (activeProgressCallback === onProgress) activeProgressCallback = null;
  }
}
