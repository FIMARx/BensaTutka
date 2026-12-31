import { describe, expect, it } from 'vitest';
import {
  applySauvolaThreshold,
  buildLedCropVariants,
  estimateDeskewAngle,
  findPylonLedClusters,
  readSevenSegmentPriceSlots,
  readSevenSegmentPriceSlotsDetailed,
  rotateGrayImage,
  type GrayImage,
  type RgbaBuffer,
} from './pylonVision';

function makeRgba(width: number, height: number, r = 12, g = 14, b = 18): RgbaBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
  return { data, width, height };
}

function fillRect(
  buf: RgbaBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number
) {
  for (let y = Math.max(0, y0); y < Math.min(buf.height, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(buf.width, x1); x++) {
      const idx = (y * buf.width + x) * 4;
      buf.data[idx] = r;
      buf.data[idx + 1] = g;
      buf.data[idx + 2] = b;
    }
  }
}

const SEG_BITS: Record<string, readonly number[]> = {
  '0': [1, 1, 1, 1, 1, 1, 0],
  '1': [0, 1, 1, 0, 0, 0, 0],
  '2': [1, 1, 0, 1, 1, 0, 1],
  '3': [1, 1, 1, 1, 0, 0, 1],
  '4': [0, 1, 1, 0, 0, 1, 1],
  '5': [1, 0, 1, 1, 0, 1, 1],
  '6': [1, 0, 1, 1, 1, 1, 1],
  '7': [1, 1, 1, 0, 0, 0, 0],
  '8': [1, 1, 1, 1, 1, 1, 1],
  '9': [1, 1, 1, 1, 0, 1, 1],
};

function drawSevenSegDigitGray(
  img: GrayImage,
  digit: string,
  ox: number,
  oy: number,
  w: number,
  h: number,
  t = 4
) {
  const bits = SEG_BITS[digit];
  if (!bits) return;
  const rect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = Math.max(0, y0); y < Math.min(img.height, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(img.width, x1); x++) {
        img.data[y * img.width + x] = 10;
      }
    }
  };
  const midY = Math.floor(h / 2);
  if (bits[0]) rect(ox + t, oy, ox + w - t, oy + t); // a
  if (bits[1]) rect(ox + w - t, oy + t, ox + w, oy + midY); // b
  if (bits[2]) rect(ox + w - t, oy + midY, ox + w, oy + h - t); // c
  if (bits[3]) rect(ox + t, oy + h - t, ox + w - t, oy + h); // d
  if (bits[4]) rect(ox, oy + midY, ox + t, oy + h - t); // e
  if (bits[5]) rect(ox, oy + t, ox + t, oy + midY); // f
  if (bits[6]) rect(ox + t, oy + midY - Math.floor(t / 2), ox + w - t, oy + midY + Math.ceil(t / 2)); // g
}

describe('Offline pylon computer-vision helpers (pylonVision)', () => {
  it('locates glowing red LED digit clusters while ignoring flat non-text green sheds', () => {
    const buf = makeRgba(400, 600);
    // Flat uniform green shed on the right (no stroke transitions)
    fillRect(buf, 290, 260, 390, 480, 40, 195, 65);
    // Three stacked red LED digit rows with crisp horizontal dark/bright stroke bars
    for (let row = 0; row < 3; row++) {
      const y0 = 180 + row * 44;
      for (let col = 0; col < 4; col++) {
        const x0 = 130 + col * 28;
        fillRect(buf, x0, y0, x0 + 5, y0 + 32, 255, 110, 40);
        fillRect(buf, x0 + 14, y0, x0 + 19, y0 + 32, 255, 110, 40);
        fillRect(buf, x0, y0, x0 + 19, y0 + 5, 255, 120, 50);
        fillRect(buf, x0, y0 + 27, x0 + 19, y0 + 32, 255, 120, 50);
      }
    }

    const clusters = findPylonLedClusters(buf, 2);
    expect(clusters.length).toBeGreaterThanOrEqual(1);
    expect(clusters[0].channel).toBe('red');
    expect(clusters[0].x0).toBeLessThanOrEqual(140);
    expect(clusters[0].x1).toBeGreaterThanOrEqual(220);

    const variants = buildLedCropVariants(buf, clusters[0]);
    expect(variants.rowBands.length).toBe(3);
  });

  it('merges vertically stacked green LED rows into a single multi-row cluster', () => {
    const buf = makeRgba(400, 600);
    for (let row = 0; row < 4; row++) {
      const y0 = 140 + row * 64;
      for (let col = 0; col < 4; col++) {
        const x0 = 140 + col * 26;
        fillRect(buf, x0, y0, x0 + 5, y0 + 30, 60, 250, 90);
        fillRect(buf, x0 + 13, y0, x0 + 18, y0 + 30, 60, 250, 90);
        fillRect(buf, x0, y0, x0 + 18, y0 + 5, 70, 255, 100);
      }
    }

    const clusters = findPylonLedClusters(buf, 2);
    expect(clusters.length).toBeGreaterThanOrEqual(1);
    expect(clusters[0].channel).toBe('green');
    expect(clusters[0].y1 - clusters[0].y0).toBeGreaterThanOrEqual(200);
  });

  it('reads 4-digit 7-segment LED price rows accurately in pure JS', () => {
    const img: GrayImage = {
      data: new Uint8ClampedArray(220 * 180).fill(255),
      width: 220,
      height: 180,
    };
    const rows = ['2044', '2144', '2374'];
    rows.forEach((digits, rIdx) => {
      const oy = 14 + rIdx * 54;
      digits.split('').forEach((ch, dIdx) => {
        const ox = 16 + dIdx * 48 + (dIdx >= 1 ? 10 : 0);
        drawSevenSegDigitGray(img, ch, ox, oy, ch === '1' ? 12 : 32, 42, 5);
      });
    });

    const slots = readSevenSegmentPriceSlots(img);
    expect(slots).toEqual([2.044, 2.144, 2.374]);
  });

  it('reads raised superscript 1/10th-cent 4th digits and flags foreign XX.XX decimal placement', () => {
    const drawDot = (img: GrayImage, cx: number, cy: number, r = 3) => {
      for (let y = cy - r; y <= cy + r; y++) {
        for (let x = cx - r; x <= cx + r; x++) {
          if (x >= 0 && x < img.width && y >= 0 && y < img.height) img.data[y * img.width + x] = 10;
        }
      }
    };

    // Finnish pylon with raised superscript 9 (2.999 / 2.179 / 2.399)
    const finImg: GrayImage = { data: new Uint8ClampedArray(220 * 180).fill(255), width: 220, height: 180 };
    ['2999', '2179', '2399'].forEach((digits, rIdx) => {
      const oy = 14 + rIdx * 54;
      digits.split('').forEach((ch, dIdx) => {
        const ox = 16 + dIdx * 46 + (dIdx >= 1 ? 10 : 0);
        const h = dIdx === 3 ? 26 : 42;
        const w = dIdx === 3 ? 22 : ch === '1' ? 12 : 30;
        drawSevenSegDigitGray(finImg, ch, ox, oy, w, h, dIdx === 3 ? 4 : 5);
      });
      drawDot(finImg, 51, oy + 38, 3);
    });
    const finRes = readSevenSegmentPriceSlotsDetailed(finImg);
    expect(finRes.foreignDecimalRows).toBe(0);
    expect(finRes.slots).toEqual([2.999, 2.179, 2.399]);

    // Swedish SEK pylon with decimal between 2nd and 3rd digit (14.99 / 16.34)
    const sekImg: GrayImage = { data: new Uint8ClampedArray(230 * 130).fill(255), width: 230, height: 130 };
    ['1499', '1634'].forEach((digits, rIdx) => {
      const oy = 14 + rIdx * 56;
      const xs = [18, 52, 108, 152];
      digits.split('').forEach((ch, dIdx) => {
        drawSevenSegDigitGray(sekImg, ch, xs[dIdx], oy, ch === '1' ? 12 : 30, 42, 5);
      });
      drawDot(sekImg, 94, oy + 38, 3);
    });
    const sekRes = readSevenSegmentPriceSlotsDetailed(sekImg);
    expect(sekRes.foreignDecimalRows).toBe(2);
    expect(sekRes.slots).toEqual([null, null]);
  });

  it('estimates camera tilt angle and straightens tilted text rows', () => {
    const img: GrayImage = {
      data: new Uint8ClampedArray(180 * 140).fill(255),
      width: 180,
      height: 140,
    };
    for (let r = 0; r < 3; r++) {
      const y0 = 18 + r * 42;
      for (let y = y0; y < y0 + 18; y++) {
        for (let x = 24; x < 156; x++) {
          img.data[y * 180 + x] = 20;
        }
      }
    }
    const tilted = rotateGrayImage(img, 7);
    const detected = estimateDeskewAngle(tilted);
    expect(Math.abs(detected - -7)).toBeLessThanOrEqual(2);
  });

  it('separates dark text cleanly across a harsh daytime shadow gradient using Sauvola thresholding', () => {
    const buf = makeRgba(120, 80, 240, 240, 240);
    // Apply strong left-to-right shadow gradient (240 -> 90)
    for (let y = 0; y < 80; y++) {
      for (let x = 0; x < 120; x++) {
        const bg = Math.round(240 - (x / 120) * 145);
        const idx = (y * 120 + x) * 4;
        buf.data[idx] = bg;
        buf.data[idx + 1] = bg;
        buf.data[idx + 2] = bg;
      }
    }
    // Dark text stroke inside the deep shadow region on the right (bg ~100, text ~25)
    fillRect(buf, 88, 30, 96, 54, 25, 25, 25);

    const out = applySauvolaThreshold(buf, 12, 0.22);
    // Text pixel in shadow becomes black (0), nearby shaded paper stays white (255)
    expect(out.data[40 * 120 + 92]).toBe(0);
    expect(out.data[40 * 120 + 75]).toBe(255);
  });
});
