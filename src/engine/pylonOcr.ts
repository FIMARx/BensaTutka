import type { FuelType, StationBrand } from '../types/fuel';
import { canReadCanvas } from './canvasTrust';
import { HIGHEST_PRICE, LOWEST_PRICE } from './fuelMath';
import {
  applySauvolaThreshold,
  buildLedCropVariants,
  findPylonLedClusters,
  readSevenSegmentPriceSlotsDetailed,
  type GrayImage,
  type LedCropVariants,
  type RgbaBuffer,
} from './pylonVision';
import { withTimeout } from './withTimeout';

export interface PylonOcrResult {
  prices: Partial<Record<FuelType, number>>;
  confidence: number; // 0..100
  detectedBrand?: StationBrand;
  rawText: string;
  passUsed: 'vision_ai' | 'led_crop' | 'standard' | 'sauvola' | 'led_inverted';
}

export interface OcrProgressUpdate {
  stage: 'loading' | 'preprocessing' | 'recognizing' | 'retrying_led';
  progress: number; // 0..100
}

const ALLOWED_FUELS = new Set<FuelType>([
  '95E10',
  '98E5',
  'diesel',
  'RE85',
  'HVO',
  'CNG',
  'LPO',
  'EV',
]);

const FUEL_LABEL_PATTERNS: Array<{ fuel: FuelType; re: RegExp }> = [
  { fuel: 'RE85', re: /\b(?:r?e\s*[8b][5s]+|eko\s*e?\s*[8b][5s]+|bio\s*85|flexfuel)\b/i },
  { fuel: 'HVO', re: /\b(?:neste\s*my|my\s*d[1il]esel|hvo\s*100|hvo|biod[1il]esel|uusiutuva)\b/i },
  { fuel: 'CNG', re: /\b(?:b[1il]okaasu|cng|cbg|kaasu|gasum)\b/i },
  { fuel: 'LPO', re: /\b(?:mp[öo0c]|mp\s*[öo0c]?|poltto[öo]ljy|moottoripoltto[öo]ljy|lpo)\b/i },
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

const FOREIGN_TWO_DIGIT_PRICE_RE = /(?<![0-9lI|])[12]\d[\s]*[.,][\s]*\d{2}(?!\d)/;

/** Detects Scandinavian 2-digit SEK/NOK price boards (e.g. 14.99 / 14.69 / 16.34) so they are never misread as EUR. */
export function hasForeignTwoDigitCurrency(rawText: string): boolean {
  let foreignLines = 0;
  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const stripped = line
      .replace(/\b(?:klo|kl)\.?\s*\d{1,2}\s*[-–—:.]\s*\d{1,2}\b/gi, ' ')
      .replace(/\b\d{1,2}\s*[-–—]\s*\d{2}\b/g, ' ');
    if (FOREIGN_TWO_DIGIT_PRICE_RE.test(stripped)) {
      foreignLines += 1;
    }
  }
  return foreignLines >= 2;
}

/**
 * Extracts plausible Finnish €/L fuel prices (e.g. 1.749, 1,839, 1749 -> 1.749) from a single OCR line.
 */
export function extractPricesFromLine(
  line: string,
  fuelHint?: FuelType,
  allowNoDecimal = false,
  allowYearRangeDigits = false
): number[] {
  const found: number[] = [];

  // Strip grade tokens (95E10, 98E5, RE85) and promo/time tokens ("klo 21-06", "-50%", "21:00")
  const cleaned = line
    .replace(/\b(?:klo|kl)\.?\s*\d{1,2}\s*[-–—:.]\s*\d{1,2}\b/gi, ' ')
    .replace(/\b\d{1,2}\s*[-–—]\s*\d{2}\b/g, ' ')
    .replace(/[-+]?\d{1,3}\s*%/g, ' ')
    .replace(/\b(?:95\s*e?\s*[1il][0o]+|98\s*e?\s*[5s]+|r?e\s*[8b][5s]+|eko\s*e?\s*[8b][5s]+|e\s*[1il][0o]|e\s*[5s]+)\b/gi, ' ')
    .replace(/\b(?:95|98)\b/g, ' ');

  // Skip Swedish/Norwegian 2-digit kronor lines (e.g. 14.99, 16.34)
  if (FOREIGN_TWO_DIGIT_PRICE_RE.test(cleaned)) return found;

  // 1. Explicit 3-decimal pattern: 1.749, 1,839, l.759, 1 . 749, 1:749
  const explicit3 = /(?<![0-9lI|])([0-3lI|])[\s]*[.,:;][\s]*([0-9lI|oODQS$B]{3})(?!\d)/g;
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
  const explicit2 = /(?<![0-9lI|])([0-3lI|])[\s]*[.,][\s]*([0-9lI|oODQS$B]{2})(?!\d)/g;
  while ((m = explicit2.exec(cleaned)) !== null) {
    const fixed = `${normalizePriceToken(m[1])}.${normalizePriceToken(m[2])}`;
    const val = Number.parseFloat(fixed);
    if (Number.isFinite(val) && isPlausibleFuelPrice(val, fuelHint)) {
      found.push(Number(val.toFixed(3)));
    }
  }
  if (found.length > 0) return found;

  // 3. Missing-decimal 4-digit LED pattern (e.g. "1749", "2044", "2 144" -> 1.749 / 2.044 / 2.144)
  if (allowNoDecimal || fuelHint) {
    const fourDigit = /\b([123lI|])\s*([0-9oODQS$B]{3})\b/g;
    while ((m = fourDigit.exec(cleaned)) !== null) {
      const digits = `${normalizePriceToken(m[1])}${normalizePriceToken(m[2])}`;
      if (!/^\d{4}$/.test(digits)) continue;
      const intVal = Number.parseInt(digits, 10);
      // Avoid interpreting years like 2024..2035 unless fuelHint or LED price-only crop expects it
      if (intVal >= 2020 && intVal <= 2035 && !fuelHint && !allowYearRangeDigits) continue;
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
 * Extracts slot-aligned price rows from digits-only OCR output on an LED crop.
 * Keeps `null` placeholders for garbled/partial digit lines (like "23" or "3144") so multi-pass
 * consensus aligns Row 0 / Row 1 / Row 2 cleanly without shifting rows upward.
 */
export function extractLedDigitSlots(digitsText: string): Array<number | null> {
  const slots: Array<number | null> = [];
  for (const rawLine of digitsText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    // Skip lone punctuation specks (e.g. ".") that aren't digit rows
    if (!/\d{2}/.test(line)) continue;
    const vals = extractPricesFromLine(line, undefined, true, true);
    slots.push(vals.length > 0 ? vals[0] : null);
  }
  return slots;
}

/** Extracts an ordered list of valid price rows from digits-only OCR output on an LED crop. */
export function extractLedDigitRows(digitsText: string): number[] {
  return extractLedDigitSlots(digitsText).filter((v): v is number => v !== null);
}

/**
 * Combines multiple threshold/PSM/smoothing/7-segment reads of the same cropped LED digit block
 * by slot-aligned row-wise majority vote while PRESERVING `null` slots so Row 1 never shifts into
 * Row 0's fuel label if Row 0 was unreadable.
 */
export function mergeMultiPassDigitSlots(
  passSlots: Array<Array<number | null>>,
  expectedRows?: number
): Array<number | null> {
  const nonEmpty = passSlots.filter((r) => r.some((v) => v !== null));
  if (nonEmpty.length === 0) return [];
  if (nonEmpty.length === 1) return nonEmpty[0];

  // Determine target row count (prefer passes matching expectedRows, or most common multi-row length)
  const lenCounts = new Map<number, number>();
  for (const slots of nonEmpty) {
    lenCounts.set(slots.length, (lenCounts.get(slots.length) ?? 0) + 1);
  }
  let targetLen = nonEmpty[0].length;
  let bestScore = -1;
  for (const [len, freq] of lenCounts.entries()) {
    const expectedBonus = expectedRows && len === expectedRows ? 18 : 0;
    const score = freq * 10 + Math.min(len, 5) * 4 + expectedBonus;
    if (score > bestScore) {
      bestScore = score;
      targetLen = len;
    }
  }

  const aligned = nonEmpty.filter((r) => r.length === targetLen);
  const consensus: Array<number | null> = [];
  for (let i = 0; i < targetLen; i++) {
    const votes = new Map<number, number>();
    let nullVotes = 0;
    for (const slots of aligned) {
      const val = slots[i];
      if (val !== null) {
        // Slightly prefer full 3-decimal Finnish prices (e.g. 2.144) over 2-decimal truncations (2.140)
        const hasThirdDecimal = Math.round(val * 1000) % 10 !== 0;
        votes.set(val, (votes.get(val) ?? 0) + (hasThirdDecimal ? 1.15 : 1.0));
      } else {
        nullVotes += 1;
      }
    }
    if (votes.size === 0) {
      consensus.push(null);
      continue;
    }
    let winner = 0;
    let topVotes = 0;
    for (const [val, count] of votes.entries()) {
      if (count > topVotes) {
        topVotes = count;
        winner = val;
      }
    }
    // Reject weak extreme spike readings (>= 3.00 €, e.g. a broken 3.888 sign misread once
    // as 3.388) when more aligned passes rejected that row as out-of-range/unreadable than voted for it.
    if (winner >= 3.0 && nullVotes >= 2 && topVotes < nullVotes * 1.15) {
      consensus.push(null);
      continue;
    }
    consensus.push(winner);
  }
  return consensus;
}

/** Convenience wrapper returning compact non-null prices when slot alignment is not needed. */
export function mergeMultiPassDigitRows(
  passSlots: Array<Array<number | null>>,
  expectedRows?: number
): number[] {
  return mergeMultiPassDigitSlots(passSlots, expectedRows).filter((v): v is number => v !== null);
}

/**
 * Pairs stacked price lines read from an auto-cropped LED digit cluster (e.g. "2044\n2144\n2374")
 * with optional Y-aligned per-row label slices or full left-strip labels, preserving null slots.
 */
export function parseLedCropOutput(
  digitsText: string,
  labelsText: string,
  confidence = 75,
  rowLabelTexts: string[] = [],
  overrideRowSlots?: Array<number | null>
): PylonOcrResult {
  const rowSlots: Array<number | null> = overrideRowSlots ?? extractLedDigitSlots(digitsText);

  // 1. Try exact Y-aligned per-row labels first (handles non-standard pylon orders like Diesel-first!)
  const rowAlignedLabels: Array<FuelType | null> =
    rowLabelTexts.length === rowSlots.length
      ? rowLabelTexts.map((txt) => {
          for (const l of txt.split(/\r?\n/)) {
            const hit = detectFuelLabelOnLine(l.trim());
            if (hit) return hit;
          }
          return null;
        })
      : [];

  // 2. Fallback: ordered unique fuel labels from the full left strip
  const fullStripLabels: FuelType[] = [];
  for (const rawLine of labelsText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const fuel = detectFuelLabelOnLine(line);
    if (fuel && !fullStripLabels.includes(fuel)) {
      fullStripLabels.push(fuel);
    }
  }

  const prices: Partial<Record<FuelType, number>> = {};
  const standardOrder: FuelType[] = ['95E10', '98E5', 'diesel', 'RE85'];
  const slicedSlots = rowSlots.slice(0, 5);
  const nonNullCount = slicedSlots.filter((v) => v !== null).length;

  // Pass 1: Assign all rows with an EXPLICIT Y-aligned label first so an unlabeled stray row
  // (e.g. promo banner or adjacent pylon border) can never steal a slot from "Futura 95" / "98" / "D".
  slicedSlots.forEach((val, idx) => {
    if (val === null) return;
    const explicit = rowAlignedLabels[idx];
    if (explicit && prices[explicit] === undefined && isPlausibleFuelPrice(val, explicit)) {
      prices[explicit] = val;
    }
  });

  // Pass 2: Assign remaining unlabeled rows, skipping stray extra rows sitting above an
  // explicitly labeled 95E10 row (e.g. banner or collage tile seam above "Futura 95").
  const firstExplicit95 = rowAlignedLabels.indexOf('95E10');
  const hasAnyRegularPrice =
    slicedSlots.some((v) => v !== null && v >= LOWEST_PRICE['95E10']);
  slicedSlots.forEach((val, idx) => {
    if (val === null || rowAlignedLabels[idx]) return;
    if (firstExplicit95 > 0 && idx < firstExplicit95) return;
    let target: FuelType | undefined;
    if (fullStripLabels.length === slicedSlots.length) {
      target = fullStripLabels[idx];
    } else if (val < LOWEST_PRICE['95E10']) {
      // Never infer unlabeled RE85 unless the pylon also has at least one regular >=1.50 € grade
      if (hasAnyRegularPrice && nonNullCount >= 2 && prices.RE85 === undefined) {
        target = 'RE85';
      }
    } else {
      target =
        standardOrder[idx] && prices[standardOrder[idx]] === undefined
          ? standardOrder[idx]
          : standardOrder.find((f) => prices[f] === undefined);
    }
    if (target && prices[target] === undefined && isPlausibleFuelPrice(val, target)) {
      prices[target] = val;
    }
  });

  const combinedLabels =
    rowLabelTexts.length > 0 ? rowLabelTexts.map((s) => s.replace(/\s+/g, ' ').trim()).join('\n') : labelsText.trim();
  const combinedRaw = [combinedLabels, digitsText.trim()].filter(Boolean).join('\n---\n');

  return {
    prices,
    confidence: Math.round(
      Math.max(0, Math.min(100, Object.keys(prices).length > 0 ? Math.max(confidence, 76) : confidence))
    ),
    detectedBrand: detectBrandFromText(`${labelsText}\n${rowLabelTexts.join('\n')}`),
    rawText: combinedRaw,
    passUsed: 'led_crop',
  };
}

/**
 * Parses messy raw OCR text from Finnish gas station pylons into structured FuelType prices.
 * Supports same-line pairs ("95E10 1.749"), split-line pairs ("95E10\n1.749"),
 * Finnish commas, missing LED decimals ("1749"), and unlabeled cropped 3-row pylons.
 */
export function parseFinnishPylonText(
  rawText: string,
  confidence = 80,
  passUsed: 'standard' | 'sauvola' | 'led_inverted' = 'standard'
): PylonOcrResult {
  if (hasForeignTwoDigitCurrency(rawText)) {
    return {
      prices: {},
      confidence: 0,
      detectedBrand: detectBrandFromText(rawText),
      rawText: rawText.trim(),
      passUsed,
    };
  }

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

function grayImageToPaddedCanvas(img: GrayImage, scale = 1, pad = 24): HTMLCanvasElement {
  const src = document.createElement('canvas');
  src.width = img.width;
  src.height = img.height;
  const sCtx = src.getContext('2d')!;
  const imgData = sCtx.createImageData(img.width, img.height);
  for (let i = 0, j = 0; i < img.data.length; i++, j += 4) {
    const v = img.data[i];
    imgData.data[j] = v;
    imgData.data[j + 1] = v;
    imgData.data[j + 2] = v;
    imgData.data[j + 3] = 255;
  }
  sCtx.putImageData(imgData, 0, 0);

  const dstW = Math.max(1, Math.round(img.width * scale));
  const dstH = Math.max(1, Math.round(img.height * scale));
  const dst = document.createElement('canvas');
  dst.width = dstW + pad * 2;
  dst.height = dstH + pad * 2;
  const dCtx = dst.getContext('2d')!;
  dCtx.fillStyle = '#ffffff';
  dCtx.fillRect(0, 0, dst.width, dst.height);
  dCtx.imageSmoothingEnabled = true;
  dCtx.imageSmoothingQuality = 'high';
  dCtx.drawImage(src, pad, pad, dstW, dstH);
  return dst;
}

/** Computes a scale factor targeting Tesseract LSTM's optimal 300–350 DPI character height (~38 px/row). */
function computeOptimalOcrScale(imgHeight: number, rowCount: number): number {
  const rows = Math.max(1, Math.min(5, rowCount));
  const targetH = Math.max(85, Math.min(220, rows * 38));
  return Math.max(0.4, Math.min(3, targetH / Math.max(1, imgHeight)));
}

interface PreparedScanBundle {
  jpegDataUri: string;
  rgba: RgbaBuffer;
  ledCandidates: LedCropVariants[];
  standardCanvas: HTMLCanvasElement;
  invertedLedCanvas: HTMLCanvasElement;
}

/**
 * Decodes and resizes the photo once on-device (stripping EXIF/GPS metadata), producing:
 * - a compact JPEG data URI for fast zero-retention Vision AI scanning, and
 * - multi-candidate deskewed LED crops + contrast-enhanced canvases for offline fallback OCR.
 */
async function prepareScanBundle(photo: Blob): Promise<PreparedScanBundle> {
  const url = URL.createObjectURL(photo);
  const drawable = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image'));
    el.src = url;
  }).finally(() => URL.revokeObjectURL(url));
  const srcWidth = drawable.naturalWidth;
  const srcHeight = drawable.naturalHeight;

  // Compact 1280px JPEG (EXIF/GPS stripped) for Vision AI + full-frame fallback passes
  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight, 1));
  const w = Math.max(1, Math.round(srcWidth * scale));
  const h = Math.max(1, Math.round(srcHeight * scale));

  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = w;
  baseCanvas.height = h;
  const bCtx = baseCanvas.getContext('2d', { willReadFrequently: true })!;
  bCtx.drawImage(drawable, 0, 0, w, h);

  const jpegDataUri = baseCanvas.toDataURL('image/jpeg', 0.86);
  const rawPixels = bCtx.getImageData(0, 0, w, h).data;
  const rgba: RgbaBuffer = { data: rawPixels, width: w, height: h };

  // Detect top 5 glowing LED digit clusters on the fast 1280px canvas, then crop each cluster
  // directly from native camera resolution (up to 2400px) so tiny far-away digits stay sharp!
  const clusters = findPylonLedClusters(rgba, 5);
  const hiScale = Math.min(1, 2400 / Math.max(srcWidth, srcHeight, 1));
  const hiW = Math.max(1, Math.round(srcWidth * hiScale));
  const hiH = Math.max(1, Math.round(srcHeight * hiScale));

  let ledCandidates: LedCropVariants[];
  if (clusters.length > 0 && hiW > w + 40) {
    const ratioX = hiW / w;
    const ratioY = hiH / h;
    ledCandidates = clusters.map((box) => {
      const padLeft = Math.round((box.x1 - box.x0) * 0.72);
      const padVert = Math.round((box.y1 - box.y0) * 0.14);
      const sx0 = Math.max(0, Math.floor((box.x0 - padLeft) * ratioX));
      const sy0 = Math.max(0, Math.floor((box.y0 - padVert) * ratioY));
      const sx1 = Math.min(hiW, Math.ceil(box.x1 * ratioX));
      const sy1 = Math.min(hiH, Math.ceil((box.y1 + padVert) * ratioY));
      const cw = Math.max(1, sx1 - sx0);
      const ch = Math.max(1, sy1 - sy0);

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = cw;
      cropCanvas.height = ch;
      const cCtx = cropCanvas.getContext('2d', { willReadFrequently: true })!;
      cCtx.drawImage(
        drawable,
        sx0 / hiScale,
        sy0 / hiScale,
        cw / hiScale,
        ch / hiScale,
        0,
        0,
        cw,
        ch
      );
      const cropRgba: RgbaBuffer = {
        data: cCtx.getImageData(0, 0, cw, ch).data,
        width: cw,
        height: ch,
      };
      const localBox = {
        ...box,
        x0: Math.max(0, Math.round(box.x0 * ratioX) - sx0),
        y0: Math.max(0, Math.round(box.y0 * ratioY) - sy0),
        x1: Math.min(cw, Math.round(box.x1 * ratioX) - sx0),
        y1: Math.min(ch, Math.round(box.y1 * ratioY) - sy0),
      };
      return buildLedCropVariants(cropRgba, localBox);
    });
  } else {
    ledCandidates = clusters.map((box) => buildLedCropVariants(rgba, box));
  }

  // Standard high-contrast grayscale canvas (daytime signs)
  const standardCanvas = document.createElement('canvas');
  standardCanvas.width = w;
  standardCanvas.height = h;
  const sCtx = standardCanvas.getContext('2d', { willReadFrequently: true })!;
  const stdData = sCtx.createImageData(w, h);
  const d1 = stdData.data;
  for (let i = 0; i < rawPixels.length; i += 4) {
    const gray = 0.299 * rawPixels[i] + 0.587 * rawPixels[i + 1] + 0.114 * rawPixels[i + 2];
    const boosted = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 128));
    d1[i] = boosted;
    d1[i + 1] = boosted;
    d1[i + 2] = boosted;
    d1[i + 3] = 255;
  }
  sCtx.putImageData(stdData, 0, 0);

  // Full-frame inverted bright-on-dark fallback
  const invertedLedCanvas = document.createElement('canvas');
  invertedLedCanvas.width = w;
  invertedLedCanvas.height = h;
  const iCtx = invertedLedCanvas.getContext('2d', { willReadFrequently: true })!;
  const invData = iCtx.createImageData(w, h);
  const d2 = invData.data;
  for (let i = 0; i < rawPixels.length; i += 4) {
    const bright = Math.max(rawPixels[i], rawPixels[i + 1], rawPixels[i + 2]);
    const inv = 255 - bright;
    const sharp = inv < 115 ? Math.max(0, inv * 0.45) : Math.min(255, 210 + (inv - 115) * 0.5);
    d2[i] = sharp;
    d2[i + 1] = sharp;
    d2[i + 2] = sharp;
    d2[i + 3] = 255;
  }
  iCtx.putImageData(invData, 0, 0);

  return { jpegDataUri, rgba, ledCandidates, standardCanvas, invertedLedCanvas };
}

async function blobToDataUriFallback(photo: Blob): Promise<string | null> {
  if (photo.size > 1_000_000) return null;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(photo);
  });
}

async function scanWithVisionApi(jpegDataUri: string): Promise<PylonOcrResult | null> {
  if (typeof fetch === 'undefined') return null;
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch('/api/scan-pylon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: jpegDataUri }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      prices?: Record<string, unknown>;
      detectedBrand?: unknown;
      rawText?: unknown;
      confidence?: unknown;
    };
    if (!data?.ok || !data.prices || typeof data.prices !== 'object') return null;

    const prices: Partial<Record<FuelType, number>> = {};
    for (const [key, rawVal] of Object.entries(data.prices)) {
      if (!ALLOWED_FUELS.has(key as FuelType)) continue;
      const fuel = key as FuelType;
      const val = typeof rawVal === 'number' ? rawVal : Number.parseFloat(String(rawVal));
      if (Number.isFinite(val) && isPlausibleFuelPrice(val, fuel)) {
        prices[fuel] = Number(val.toFixed(3));
      }
    }
    if (Object.keys(prices).length === 0) return null;

    return {
      prices,
      confidence:
        typeof data.confidence === 'number' && Number.isFinite(data.confidence)
          ? Math.round(Math.max(0, Math.min(100, data.confidence)))
          : 96,
      detectedBrand: typeof data.detectedBrand === 'string' ? (data.detectedBrand as StationBrand) : undefined,
      rawText: typeof data.rawText === 'string' ? data.rawText : '',
      passUsed: 'vision_ai',
    };
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

type TesseractWorker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;
let cachedWorkerPromise: Promise<TesseractWorker> | null = null;
let activeProgressCallback: ((update: OcrProgressUpdate) => void) | null = null;

/** Thrown when the reader itself, a download of several megabytes, does not start. */
export class PhotoReaderUnavailableError extends Error {}

const READER_START_LIMIT_MS = 90_000;
const FULL_WHITELIST = '0123456789.,ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÄÖÅäöå -/';
const DIGITS_WHITELIST = '0123456789.,';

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
    tessedit_char_whitelist: FULL_WHITELIST,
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

async function recognizeLedCandidate(
  worker: TesseractWorker,
  cand: LedCropVariants
): Promise<PylonOcrResult> {
  const expectedRows = cand.rowBands.length >= 2 && cand.rowBands.length <= 5 ? cand.rowBands.length : 3;
  // Target Tesseract LSTM's 300–400 DPI sweet spot (~44–52 px per digit row) instead of overscaling
  const optScale = computeOptimalOcrScale(cand.digitsNormal.height, expectedRows);
  const labelScale = Math.max(1.2, Math.min(3, (expectedRows * 60) / Math.max(1, cand.labelsFull.height)));

  const passSlots: Array<Array<number | null>> = [];
  const rawDigitOutputs: string[] = [];
  let bestConf = 0;

  // Pass 0 (<5ms pure JS, zero network/WASM): multi-variant connected-component 7-segment reader!
  // Reads normal, anti-bloom, and dim-boost views so geometric LED segments carry strong consensus
  // weight even when Tesseract confuses 7-segment "9"↔"3" or "7"↔"1".
  const segVariants = [cand.digitsNormal, cand.digitsAntiBloom, cand.digitsDimBoost, cand.digitsSmoothed];
  let foreignSegRows = 0;
  let bestSevenSegSlots: Array<number | null> = [];
  const segResults = segVariants.map((variant) =>
    readSevenSegmentPriceSlotsDetailed(variant, 95, 0.8, HIGHEST_PRICE)
  );
  for (const seg of segResults) {
    foreignSegRows = Math.max(foreignSegRows, seg.foreignDecimalRows);
    if (seg.slots.some((v) => v !== null)) {
      passSlots.push(seg.slots);
      // High-confidence geometric reads (>= 0.85 L1 avg per row) get an extra vote in consensus
      // (skip single-pass boost for extreme >=3.00€ spike values so glitches need multi-pass agreement)
      if (seg.confidences.some((c, idx) => c >= 0.85 && (seg.slots[idx] ?? 0) < 3.0)) {
        passSlots.push(
          seg.slots.map((v, idx) => (seg.confidences[idx] >= 0.85 && v !== null && v < 3.0 ? v : null))
        );
      }
      if (seg.slots.filter((v) => v !== null).length > bestSevenSegSlots.filter((v) => v !== null).length) {
        bestSevenSegSlots = seg.slots;
      }
      rawDigitOutputs.push(seg.slots.map((v) => (v !== null ? v.toFixed(3) : '—')).join('\n'));
      bestConf = Math.max(bestConf, 88);
    }
  }
  // When normal and anti-bloom 7-segment passes agree identically on a row's exact 4-digit price,
  // reinforce that geometric lock so Tesseract "9↔3" or "7↔1" misreads cannot outvote it.
  if (segResults[0].slots.length > 0 && segResults[0].slots.length === segResults[1].slots.length) {
    const agreed = segResults[0].slots.map((v, idx) => (v !== null && v === segResults[1].slots[idx] ? v : null));
    if (agreed.some((v) => v !== null)) {
      passSlots.push(agreed);
      passSlots.push(agreed);
    }
  }
  if (foreignSegRows >= 2) {
    return { prices: {}, confidence: 0, rawText: '', passUsed: 'led_crop' };
  }

  let foreignOcrPasses = 0;
  const runDigitPass = async (img: GrayImage, psm: '4' | '6', scale: number) => {
    await worker.setParameters({
      tessedit_pageseg_mode: psm as never,
      tessedit_char_whitelist: DIGITS_WHITELIST,
    });
    const res = await worker.recognize(grayImageToPaddedCanvas(img, scale, 20));
    const txt = res.data.text ?? '';
    if (hasForeignTwoDigitCurrency(txt)) foreignOcrPasses += 1;
    const slots = extractLedDigitSlots(txt);
    if (slots.some((v) => v !== null)) passSlots.push(slots);
    if (txt.trim()) rawDigitOutputs.push(txt.trim());
    bestConf = Math.max(bestConf, res.data.confidence ?? 0);
    return slots;
  };

  // Pass 1: primary anti-aliased LED core at 300–350 DPI sweet-spot height (PSM 4 excels at price columns)
  const s1 = await runDigitPass(cand.digitsNormal, '4', optScale);

  // Pass 2: Gaussian-smoothed LED core (bridges 7-segment LED bezel gaps, rescues "7" vs "1")
  const s2 = await runDigitPass(cand.digitsSmoothed, '6', optScale);

  const sevenSegDisagrees =
    bestSevenSegSlots.length === s1.length &&
    bestSevenSegSlots.some((v, idx) => v !== null && s1[idx] !== null && v !== s1[idx]);
  const hasSubRegularPrice = s1.some((v) => v !== null && v < LOWEST_PRICE['95E10']);

  const twoPassesAgreeFull =
    !sevenSegDisagrees &&
    !hasSubRegularPrice &&
    s1.length >= expectedRows &&
    s1.every((v) => v !== null) &&
    s1.length === s2.length &&
    s1.every((v, idx) => v === s2[idx]);

  // Pass 3 (when Pass 1 & 2 disagree, 7-seg disagrees, or missed a row): higher scale + anti-bloom + dim boost
  if (!twoPassesAgreeFull) {
    await runDigitPass(cand.digitsNormal, '4', optScale * 1.35);
    await runDigitPass(cand.digitsAntiBloom, '4', optScale);
    await runDigitPass(cand.digitsDimBoost, '6', optScale);
  }

  if (foreignOcrPasses >= 1 || hasForeignTwoDigitCurrency(rawDigitOutputs.join('\n'))) {
    return { prices: {}, confidence: 0, rawText: rawDigitOutputs.filter(Boolean).join('\n'), passUsed: 'led_crop' };
  }

  let consensusSlots = mergeMultiPassDigitSlots(passSlots, expectedRows);
  const validCount = (arr: Array<number | null>) => arr.filter((v) => v !== null).length;

  // Pass 4: If whole-block OCR missed any detected horizontal row band,
  // slice ONLY the missing row bands individually and run single-line OCR (PSM 7) to rescue them!
  if (
    cand.rowBands.length >= 2 &&
    cand.rowBands.length <= 5 &&
    validCount(consensusSlots) < cand.rowBands.length
  ) {
    await worker.setParameters({
      tessedit_pageseg_mode: '7' as never,
      tessedit_char_whitelist: DIGITS_WHITELIST,
    });
    const rescuedSlots: Array<number | null> =
      consensusSlots.length === cand.rowBands.length
        ? [...consensusSlots]
        : new Array<number | null>(cand.rowBands.length).fill(null);

    let foreignRescuedRows = 0;
    for (let ri = 0; ri < cand.rowBands.length; ri++) {
      if (rescuedSlots[ri] !== null) continue;
      const band = cand.rowBands[ri];
      const padY = Math.max(2, Math.round((band.y1 - band.y0) * 0.1));
      const sy0 = Math.max(0, band.y0 - padY);
      const sy1 = Math.min(cand.digitsNormal.height, band.y1 + padY);
      const sh = Math.max(1, sy1 - sy0);
      const sliceData = new Uint8ClampedArray(cand.digitsNormal.width * sh);
      for (let y = 0; y < sh; y++) {
        const off = (sy0 + y) * cand.digitsNormal.width;
        sliceData.set(
          cand.digitsNormal.data.subarray(off, off + cand.digitsNormal.width),
          y * cand.digitsNormal.width
        );
      }
      const rowScale = Math.max(0.6, Math.min(2.5, 42 / Math.max(1, sh)));
      const rowRes = await worker.recognize(
        grayImageToPaddedCanvas({ data: sliceData, width: cand.digitsNormal.width, height: sh }, rowScale, 18)
      );
      const rowTxt = rowRes.data.text ?? '';
      if (FOREIGN_TWO_DIGIT_PRICE_RE.test(rowTxt)) {
        foreignRescuedRows += 1;
        continue;
      }
      const vals = extractLedDigitRows(rowTxt);
      if (vals.length > 0) rescuedSlots[ri] = vals[0];
    }
    if (foreignRescuedRows >= 1 && validCount(consensusSlots) === 0) {
      return { prices: {}, confidence: 0, rawText: rawDigitOutputs.filter(Boolean).join('\n'), passUsed: 'led_crop' };
    }
    if (validCount(rescuedSlots) > validCount(consensusSlots)) {
      consensusSlots = rescuedSlots;
    }
  }

  if (validCount(consensusSlots) === 0) {
    return {
      prices: {},
      confidence: 0,
      rawText: rawDigitOutputs.filter(Boolean).join('\n'),
      passUsed: 'led_crop',
    };
  }

  // Read left fuel labels — prefer exact Y-aligned per-row slices when row count matches!
  await worker.setParameters({
    tessedit_pageseg_mode: '6' as never,
    tessedit_char_whitelist: FULL_WHITELIST,
  });

  const rowLabelTexts: string[] = [];
  if (cand.rowLabelSlices.length === consensusSlots.length) {
    for (const slice of cand.rowLabelSlices) {
      const lRes = await worker.recognize(grayImageToPaddedCanvas(slice, labelScale, 20));
      rowLabelTexts.push(lRes.data.text?.trim() ?? '');
      bestConf = Math.max(bestConf, lRes.data.confidence ?? 0);
    }
  }

  // Also read full label strip if any non-null row lacked an explicit match
  const matchedSliceCount = rowLabelTexts.filter((t, idx) =>
    consensusSlots[idx] !== null &&
    t.split(/\r?\n/).some((line) => detectFuelLabelOnLine(line.trim()) !== null)
  ).length;
  let fullLabelsText = '';
  if (matchedSliceCount < validCount(consensusSlots)) {
    const fullLblRes = await worker.recognize(grayImageToPaddedCanvas(cand.labelsFull, labelScale, 24));
    fullLabelsText = fullLblRes.data.text?.trim() ?? '';
    bestConf = Math.max(bestConf, fullLblRes.data.confidence ?? 0);
  }

  // If a row's consensus price is impossible for its explicitly read fuel label (e.g. Tesseract
  // misread "1.924" as "1.324" on a "Futura D" diesel row where min is 1.50 €), check whether any
  // aligned pass read a plausible price for that exact row and fuel grade!
  if (rowLabelTexts.length === consensusSlots.length) {
    const alignedPasses = passSlots.filter((r) => r.length === consensusSlots.length);
    for (let idx = 0; idx < consensusSlots.length; idx++) {
      const lblFuel = rowLabelTexts[idx]
        .split(/\r?\n/)
        .map((l) => detectFuelLabelOnLine(l.trim()))
        .find((f): f is FuelType => f !== null);
      const curVal = consensusSlots[idx];
      if (lblFuel && curVal !== null && !isPlausibleFuelPrice(curVal, lblFuel)) {
        const validVotes = new Map<number, number>();
        for (const p of alignedPasses) {
          const pv = p[idx];
          if (pv !== null && isPlausibleFuelPrice(pv, lblFuel)) {
            validVotes.set(pv, (validVotes.get(pv) ?? 0) + 1);
          }
        }
        let bestValid: number | null = null;
        let bestCount = 0;
        for (const [val, cnt] of validVotes.entries()) {
          if (cnt > bestCount) {
            bestCount = cnt;
            bestValid = val;
          }
        }
        if (bestValid !== null) {
          consensusSlots = [...consensusSlots];
          consensusSlots[idx] = bestValid;
        }
      }
    }
  }

  return parseLedCropOutput(
    consensusSlots.map((v) => (v !== null ? v.toFixed(3) : '')).filter(Boolean).join('\n'),
    fullLabelsText,
    bestConf,
    rowLabelTexts,
    consensusSlots
  );
}

/**
 * Reads fuel and EV prices from a sign photo:
 * 1) Primary: resizes on-device (stripping EXIF/GPS) and scans via BensaTutka's zero-retention
 *    Cloudflare Workers AI vision endpoint (/api/scan-pylon) for fast, high-accuracy day & night LED reading.
 * 2) Fallback (offline / AI unavailable): multi-color & white-on-dark LED auto-cropper with
 *    auto-deskew, multi-threshold consensus voting, Y-aligned label pairing, and Sauvola
 *    adaptive thresholding for shaded daytime signs.
 */
export async function scanPylonImageWithOcr(
  photo: Blob,
  onProgress: (update: OcrProgressUpdate) => void
): Promise<PylonOcrResult> {
  onProgress({ stage: 'preprocessing', progress: 15 });
  const readableCanvas = canReadCanvas();
  const bundle = readableCanvas ? await prepareScanBundle(photo) : null;
  const uploadDataUri = bundle?.jpegDataUri ?? (await blobToDataUriFallback(photo));

  // Tier 1: Fast zero-retention Vision AI reader
  if (uploadDataUri) {
    onProgress({ stage: 'recognizing', progress: 45 });
    const aiResult = await scanWithVisionApi(uploadDataUri);
    if (aiResult && Object.keys(aiResult.prices).length > 0) {
      onProgress({ stage: 'recognizing', progress: 100 });
      return aiResult;
    }
  }

  // Tier 2: High-accuracy offline CV + multi-pass Tesseract engine
  activeProgressCallback = onProgress;
  try {
    const worker = await getOcrWorker();
    let best: PylonOcrResult = {
      prices: {},
      confidence: 0,
      rawText: '',
      passUsed: 'standard',
    };

    // 2a. Multi-candidate glowing LED crops (red/green/amber/white-on-dark) with deskew + consensus
    if (bundle && bundle.ledCandidates.length > 0) {
      onProgress({ stage: 'retrying_led', progress: 35 });
      for (const cand of bundle.ledCandidates) {
        const res = await recognizeLedCandidate(worker, cand);
        if (Object.keys(res.prices).length > Object.keys(best.prices).length) {
          best = res;
        }
        if (Object.keys(best.prices).length >= 2) {
          return best;
        }
      }
    }

    // 2b. Standard contrast-boosted full-frame pass (clean daytime signs)
    await worker.setParameters({
      tessedit_pageseg_mode: '3' as never,
      tessedit_char_whitelist: FULL_WHITELIST,
    });
    const first = await worker.recognize(bundle?.standardCanvas ?? photo);
    const parsedFirst = parseFinnishPylonText(
      first.data.text ?? '',
      first.data.confidence ?? 0,
      'standard'
    );
    if (Object.keys(parsedFirst.prices).length > Object.keys(best.prices).length) {
      best = parsedFirst;
    }
    if (!bundle || Object.keys(best.prices).length >= 2) {
      return best;
    }

    // 2c. Sauvola local adaptive threshold pass (unevenly shaded daytime / outdoor printed boards)
    onProgress({ stage: 'retrying_led', progress: 65 });
    const sauvolaGray = applySauvolaThreshold(bundle.rgba, 15, 0.22);
    const sauvolaCanvas = grayImageToPaddedCanvas(sauvolaGray, 1, 20);
    await worker.setParameters({
      tessedit_pageseg_mode: '6' as never,
      tessedit_char_whitelist: FULL_WHITELIST,
    });
    const sauvolaRes = await worker.recognize(sauvolaCanvas);
    const parsedSauvola = parseFinnishPylonText(
      sauvolaRes.data.text ?? '',
      sauvolaRes.data.confidence ?? 0,
      'sauvola'
    );
    if (Object.keys(parsedSauvola.prices).length > Object.keys(best.prices).length) {
      best = parsedSauvola;
    }
    if (Object.keys(best.prices).length >= 2) {
      return best;
    }

    // 2d. Full-frame inverted bright-on-dark fallback
    onProgress({ stage: 'retrying_led', progress: 82 });
    await worker.setParameters({
      tessedit_pageseg_mode: '3' as never,
      tessedit_char_whitelist: FULL_WHITELIST,
    });
    const second = await worker.recognize(bundle.invertedLedCanvas);
    const parsedSecond = parseFinnishPylonText(
      second.data.text ?? '',
      second.data.confidence ?? 0,
      'led_inverted'
    );

    const bestCount = Object.keys(best.prices).length;
    const secondCount = Object.keys(parsedSecond.prices).length;
    if (secondCount > bestCount) {
      return parsedSecond;
    }
    if (bestCount > 0 && secondCount > 0) {
      return {
        prices: { ...parsedSecond.prices, ...best.prices },
        confidence: Math.max(best.confidence, parsedSecond.confidence),
        detectedBrand: best.detectedBrand ?? parsedSecond.detectedBrand,
        rawText: `${best.rawText}\n---\n${parsedSecond.rawText}`,
        passUsed: best.passUsed,
      };
    }

    return secondCount > 0 ? parsedSecond : best;
  } finally {
    // A newer photo may be waiting for the same reader
    if (activeProgressCallback === onProgress) activeProgressCallback = null;
  }
}
