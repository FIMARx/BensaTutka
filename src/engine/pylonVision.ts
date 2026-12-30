/**
 * Pure-pixel computer vision helpers for offline gas station pylon OCR.
 * Operates on raw RGBA buffers (zero DOM dependency) so every algorithm is fast,
 * deterministic, and directly unit-testable.
 *
 * Handles:
 *  - Red / orange LEDs (Neste, St1, SEO, OKQ8, Ingo)
 *  - Green LEDs (ABC, Gasum)
 *  - Amber / yellow LEDs (St1, ABC, Shell)
 *  - White LEDs on dark panels (modern Neste Express, St1, ABC, Preem)
 *  - Shaded / uneven daytime printed signs via Sauvola local adaptive thresholding
 *  - Projection-variance deskewing (±10° one-handed car shots)
 *  - Vertical neon border stripping & Y-aligned row splitting for exact fuel-label pairing
 */

export interface RgbaBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface GrayImage {
  data: Uint8ClampedArray; // 0 = black ink, 255 = white paper
  width: number;
  height: number;
}

export type LedChannel = 'red' | 'green' | 'amber' | 'white_on_dark';

export interface PylonCluster {
  channel: LedChannel;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  pixels: number;
  score: number;
}

export interface RowBand {
  y0: number;
  y1: number;
}

export interface LedCropVariants {
  channel: LedChannel;
  box: PylonCluster;
  deskewDeg: number;
  /** Primary anti-aliased dark-on-white digits (balanced night/day LEDs). */
  digitsNormal: GrayImage;
  /** Light 3×3 Gaussian-smoothed digits (bridges 7-segment LED gaps for Tesseract LSTM). */
  digitsSmoothed: GrayImage;
  /** Tighter high-percentile core cut (kills heavy night bloom, fog, and rain glare). */
  digitsAntiBloom: GrayImage;
  /** Lower-percentile boost (recovers dim LEDs under bright Finnish daytime sun). */
  digitsDimBoost: GrayImage;
  /** Adjacent left fuel-label strip (e.g. "Futura 95", "98", "D", "E85"), border-stripped. */
  labelsFull: GrayImage;
  /** Detected horizontal digit row bands inside the cropped box (for exact Y-aligned label pairing). */
  rowBands: RowBand[];
  /** Individual Y-aligned label slices corresponding 1:1 with `rowBands`. */
  rowLabelSlices: GrayImage[];
}

export function percentileFloat(values: Float32Array, p: number): number {
  if (values.length === 0) return 0;
  // Subsample large arrays for <1ms speed while keeping high accuracy
  const step = values.length > 12_000 ? Math.ceil(values.length / 12_000) : 1;
  const sampleLen = Math.ceil(values.length / step);
  const sample = new Float32Array(sampleLen);
  for (let i = 0, j = 0; i < values.length; i += step, j++) {
    sample[j] = values[i];
  }
  sample.sort();
  const idx = Math.max(0, Math.min(sample.length - 1, Math.floor((p / 100) * (sample.length - 1))));
  return sample[idx];
}

/**
 * Counts horizontal bright/dark transitions inside a candidate bounding box.
 * Price digits create many crisp alternating stroke edges along each row, whereas flat
 * illuminated walls, green sheds, sky patches, or glowing halos have low transition density.
 */
function measureStrokeTransitionDensity(
  buf: RgbaBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  channel: LedChannel
): number {
  const { data, width } = buf;
  const bw = x1 - x0;
  const bh = y1 - y0;
  if (bw < 16 || bh < 16) return 0;

  const yStep = Math.max(1, Math.floor(bh / 36));
  const xStep = Math.max(1, Math.floor(bw / 96));
  let transitions = 0;
  let samples = 0;

  for (let y = y0; y < y1; y += yStep) {
    const rowOff = y * width * 4;
    let prevOn = false;
    let hasPrev = false;
    for (let x = x0; x < x1; x += xStep) {
      const idx = rowOff + x * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      let on = false;
      if (channel === 'red') {
        on = 0.62 * r + 0.38 * g > 165 && r - b > 35;
      } else if (channel === 'green') {
        on = 0.62 * g + 0.38 * r > 155 && g - b > 25;
      } else if (channel === 'amber') {
        on = 0.55 * r + 0.45 * g > 170 && Math.min(r, g) - b > 45;
      } else {
        on = 0.299 * r + 0.587 * g + 0.114 * b > 175;
      }
      if (hasPrev && on !== prevOn) transitions += 1;
      prevOn = on;
      hasPrev = true;
      samples += 1;
    }
  }

  return samples > 0 ? transitions / samples : 0;
}

/**
 * Finds the top candidate glowing LED digit clusters across red, green, amber, and white-on-dark
 * channels, ranked by pixel mass × stroke-transition texture so digits beat sheds, skies, and glare.
 */
export function findPylonLedClusters(buf: RgbaBuffer, maxCandidates = 3): PylonCluster[] {
  const { data, width: w, height: h } = buf;
  if (w < 48 || h < 48) return [];

  const cell = Math.max(10, Math.floor(Math.min(w, h) / 40));
  const gw = Math.ceil(w / cell);
  const gh = Math.ceil(h / cell);
  const cellArea = cell * cell;
  const minCellPixels = Math.max(5, Math.floor(cellArea * 0.02));
  const maxBoxArea = w * h * 0.45;

  const coloredChannels: Array<'red' | 'green' | 'amber'> = ['red', 'green', 'amber'];
  const candidates: PylonCluster[] = [];

  const extractGridComponents = (grid: Int32Array, channel: LedChannel, minPixPerCell: number) => {
    const visited = new Uint8Array(gw * gh);
    for (let cy = 0; cy < gh; cy++) {
      for (let cx = 0; cx < gw; cx++) {
        const startIdx = cy * gw + cx;
        if (visited[startIdx] || grid[startIdx] < minPixPerCell) continue;

        const stack: number[] = [startIdx];
        visited[startIdx] = 1;
        let pixSum = 0;
        let minX = cx;
        let maxX = cx;
        let minY = cy;
        let maxY = cy;

        while (stack.length > 0) {
          const cur = stack.pop()!;
          const curY = Math.floor(cur / gw);
          const curX = cur - curY * gw;
          pixSum += grid[cur];
          if (curX < minX) minX = curX;
          if (curX > maxX) maxX = curX;
          if (curY < minY) minY = curY;
          if (curY > maxY) maxY = curY;

          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = curX + dx;
              const ny = curY + dy;
              if (nx < 0 || nx >= gw || ny < 0 || ny >= gh) continue;
              const nIdx = ny * gw + nx;
              if (!visited[nIdx] && grid[nIdx] >= minPixPerCell) {
                visited[nIdx] = 1;
                stack.push(nIdx);
              }
            }
          }
        }

        const x0 = minX * cell;
        const y0 = minY * cell;
        const x1 = Math.min(w, (maxX + 1) * cell);
        const y1 = Math.min(h, (maxY + 1) * cell);
        const bw = x1 - x0;
        const bh = y1 - y0;
        const area = bw * bh;
        if (bw < 32 || bh < 24 || area > maxBoxArea) continue;
        const aspect = bw / bh;
        if (aspect < 0.25 || aspect > 3.6) continue;
        if (pixSum < 220) continue;

        const transitionDensity = measureStrokeTransitionDensity(buf, x0, y0, x1, y1, channel);
        // Flat uniform patches (green sheds, car roofs, bright walls) have near-zero stroke transitions
        if (transitionDensity < 0.015) continue;

        const fillDensity = pixSum / Math.max(1, area);
        // Colored LED channels are slightly preferred over white-on-dark when both overlap
        const channelPrior = channel === 'white_on_dark' ? 0.82 : 1.0;
        const score =
          pixSum *
          Math.min(1.6, fillDensity * 3.5) *
          Math.min(3.5, 0.4 + transitionDensity * 18) *
          channelPrior;

        candidates.push({ channel, x0, y0, x1, y1, pixels: pixSum, score });
      }
    }
  };

  // 1. Colored LED channels (red/orange, green, amber)
  for (const channel of coloredChannels) {
    const grid = new Int32Array(gw * gh);
    for (let y = 0; y < h; y++) {
      const gy = Math.floor(y / cell) * gw;
      const rowOff = y * w * 4;
      for (let x = 0; x < w; x++) {
        const idx = rowOff + x * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        let hit = false;
        if (channel === 'red') {
          hit = r > 155 && r - Math.max(g, b) > 58;
        } else if (channel === 'green') {
          hit = g > 140 && g - Math.max(r, b) > 45;
        } else {
          hit = r > 165 && g > 115 && Math.min(r, g) - b > 58;
        }
        if (hit) grid[gy + Math.floor(x / cell)] += 1;
      }
    }
    extractGridComponents(grid, channel, minCellPixels);
  }

  // 2. White / cool-white LED digits on a dark pylon panel (bimodal bright + dark cell texture)
  const whiteBright = new Int32Array(gw * gh);
  const darkBg = new Int32Array(gw * gh);
  for (let y = 0; y < h; y++) {
    const gy = Math.floor(y / cell) * gw;
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) {
      const idx = rowOff + x * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const cellIdx = gy + Math.floor(x / cell);
      if (lum > 185 && sat < 65) {
        whiteBright[cellIdx] += 1;
      } else if (lum < 90) {
        darkBg[cellIdx] += 1;
      }
    }
  }
  const whiteTextGrid = new Int32Array(gw * gh);
  for (let i = 0; i < whiteTextGrid.length; i++) {
    const brightFrac = whiteBright[i] / cellArea;
    const darkFrac = darkBg[i] / cellArea;
    // Bimodal text cell: bright strokes sitting on dark panel (rejects solid sky/snow & solid black)
    if (brightFrac >= 0.05 && brightFrac <= 0.58 && darkFrac >= 0.25) {
      whiteTextGrid[i] = whiteBright[i];
    }
  }
  extractGridComponents(whiteTextGrid, 'white_on_dark', Math.max(6, Math.floor(cellArea * 0.05)));

  // Merge vertically stacked same-channel price rows into one unified multi-row price panel
  // (e.g. ABC green LEDs or white-on-dark LEDs with dark vertical spacing between rows)
  const mergedCandidates: PylonCluster[] = [];
  const byChannel = new Map<LedChannel, PylonCluster[]>();
  for (const c of candidates) {
    const list = byChannel.get(c.channel) ?? [];
    list.push(c);
    byChannel.set(c.channel, list);
  }
  for (const [channel, group] of byChannel.entries()) {
    group.sort((a, b) => a.y0 - b.y0);
    const used = new Uint8Array(group.length);
    for (let i = 0; i < group.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      let cur = { ...group[i] };
      let mergedCount = 1;
      let changed = true;
      while (changed) {
        changed = false;
        const curW = cur.x1 - cur.x0;
        const curRowH = (cur.y1 - cur.y0) / mergedCount;
        for (let j = 0; j < group.length; j++) {
          if (used[j]) continue;
          const other = group[j];
          const otherW = other.x1 - other.x0;
          const otherH = other.y1 - other.y0;
          // Require strong horizontal alignment (>= 45% overlap of narrower box)
          const overlapX = Math.min(cur.x1, other.x1) - Math.max(cur.x0, other.x0);
          if (overlapX < Math.min(curW, otherW) * 0.45) continue;
          // Vertical gap between rows must be reasonable (typical pylon row spacing <= 2.4x row height)
          const vGap = Math.max(0, Math.max(other.y0 - cur.y1, cur.y0 - other.y1));
          const maxGap = Math.max(cell * 4, Math.max(curRowH, otherH) * 2.4);
          if (vGap > maxGap) continue;
          const nx0 = Math.min(cur.x0, other.x0);
          const ny0 = Math.min(cur.y0, other.y0);
          const nx1 = Math.max(cur.x1, other.x1);
          const ny1 = Math.max(cur.y1, other.y1);
          if ((nx1 - nx0) * (ny1 - ny0) > maxBoxArea) continue;

          used[j] = 1;
          cur = {
            channel,
            x0: nx0,
            y0: ny0,
            x1: nx1,
            y1: ny1,
            pixels: cur.pixels + other.pixels,
            score: cur.score + other.score,
          };
          mergedCount += 1;
          changed = true;
        }
      }
      // Bonus for genuine multi-row stacked price panels
      if (mergedCount >= 2) {
        cur.score *= 1 + Math.min(mergedCount, 4) * 0.45;
      }
      mergedCandidates.push(cur);
    }
  }

  mergedCandidates.sort((a, b) => b.score - a.score);

  // Deduplicate heavily overlapping boxes (keep highest-scoring channel per spatial region)
  const deduped: PylonCluster[] = [];
  for (const c of mergedCandidates) {
    const overlapsExisting = deduped.some((kept) => {
      const ix0 = Math.max(c.x0, kept.x0);
      const iy0 = Math.max(c.y0, kept.y0);
      const ix1 = Math.min(c.x1, kept.x1);
      const iy1 = Math.min(c.y1, kept.y1);
      if (ix1 <= ix0 || iy1 <= iy0) return false;
      const inter = (ix1 - ix0) * (iy1 - iy0);
      const minArea = Math.min((c.x1 - c.x0) * (c.y1 - c.y0), (kept.x1 - kept.x0) * (kept.y1 - kept.y0));
      return inter / Math.max(1, minArea) > 0.65;
    });
    if (!overlapsExisting) {
      deduped.push(c);
      if (deduped.length >= maxCandidates) break;
    }
  }

  return deduped;
}

/** Rotates a grayscale image (white background 255) by `deg` degrees around its center using bilinear sampling. */
export function rotateGrayImage(img: GrayImage, deg: number): GrayImage {
  if (Math.abs(deg) < 0.25) return img;
  const { data, width: w, height: h } = img;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const out = new Uint8ClampedArray(w * h);

  for (let y = 0; y < h; y++) {
    const dy = y - cy;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const sx = cos * dx + sin * dy + cx;
      const sy = -sin * dx + cos * dy + cy;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) {
        out[rowOff + x] = 255;
        continue;
      }
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = y0 * w + x0;
      const v00 = data[i00];
      const v10 = data[i00 + 1];
      const v01 = data[i00 + w];
      const v11 = data[i00 + w + 1];
      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      out[rowOff + x] = Math.round(top + (bot - top) * fy);
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * Estimates small camera tilt (±10°) by maximizing the variance of horizontal ink projections:
 * level price rows produce sharp alternating dark-row / white-gap bands.
 */
export function estimateDeskewAngle(img: GrayImage): number {
  const { data, width: w, height: h } = img;
  if (w < 24 || h < 24) return 0;

  const scoreAngle = (deg: number): number => {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const cx = (w - 1) / 2;
    const cy = (h - 1) / 2;
    const rowInk = new Float64Array(h);
    const xStep = w > 180 ? 2 : 1;

    for (let y = 0; y < h; y++) {
      const dy = y - cy;
      let sum = 0;
      for (let x = 0; x < w; x += xStep) {
        const dx = x - cx;
        const sx = Math.round(cos * dx + sin * dy + cx);
        const sy = Math.round(-sin * dx + cos * dy + cy);
        if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
          sum += 255 - data[sy * w + sx];
        }
      }
      rowInk[y] = sum;
    }

    let mean = 0;
    for (let y = 0; y < h; y++) mean += rowInk[y];
    mean /= h;
    let variance = 0;
    for (let y = 0; y < h; y++) {
      const diff = rowInk[y] - mean;
      variance += diff * diff;
    }
    return variance / h;
  };

  // Coarse search (-10° to +10° in 2° steps)
  const zeroScore = scoreAngle(0);
  let bestAngle = 0;
  let bestScore = zeroScore;
  for (let deg = -10; deg <= 10; deg += 2) {
    if (deg === 0) continue;
    const sc = scoreAngle(deg);
    if (sc > bestScore) {
      bestScore = sc;
      bestAngle = deg;
    }
  }
  // Fine search (±1° around best)
  for (const delta of [-1, 1]) {
    const cand = bestAngle + delta;
    if (cand === 0 || Math.abs(cand) > 11) continue;
    const sc = scoreAngle(cand);
    if (sc > bestScore) {
      bestScore = sc;
      bestAngle = cand;
    }
  }
  // Only rotate if tilt is meaningful (>= 4°) and improves row alignment by >= 18%
  // (avoids unnecessary bilinear resampling blur on already-level photos).
  return Math.abs(bestAngle) >= 4 && bestScore > zeroScore * 1.18 ? bestAngle : 0;
}

/** Fast 3×3 Gaussian smoothing ([1,2,1; 2,4,2; 1,2,1]/16) to bridge thin 7-segment LED bezel gaps. */
export function smoothGrayImage(img: GrayImage): GrayImage {
  const { data, width: w, height: h } = img;
  if (w < 3 || h < 3) return img;
  const out = new Uint8ClampedArray(w * h);
  out.fill(255);
  for (let y = 1; y < h - 1; y++) {
    const r0 = (y - 1) * w;
    const r1 = y * w;
    const r2 = (y + 1) * w;
    for (let x = 1; x < w - 1; x++) {
      const val =
        data[r0 + x - 1] +
        2 * data[r0 + x] +
        data[r0 + x + 1] +
        2 * data[r1 + x - 1] +
        4 * data[r1 + x] +
        2 * data[r1 + x + 1] +
        data[r2 + x - 1] +
        2 * data[r2 + x] +
        data[r2 + x + 1];
      out[r1 + x] = val >> 4;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * Strips solid continuous vertical neon frame bars (an unbroken vertical stroke spanning >= 78%
 * of the crop height) to pure white (255), without ever slicing stacked digit strokes that have
 * horizontal white gaps between price rows.
 */
function stripVerticalBorderBars(img: GrayImage, darkThreshold = 150, minContinuousRun = 0.78): GrayImage {
  const { data, width: w, height: h } = img;
  const out = new Uint8ClampedArray(data);
  const runLimit = h * minContinuousRun;
  for (let x = 0; x < w; x++) {
    let run = 0;
    let maxRun = 0;
    for (let y = 0; y < h; y++) {
      if (out[y * w + x] < darkThreshold) {
        run += 1;
        if (run > maxRun) maxRun = run;
      } else {
        run = 0;
      }
    }
    if (maxRun >= runLimit) {
      for (let y = 0; y < h; y++) {
        out[y * w + x] = 255;
      }
    }
  }
  return { data: out, width: w, height: h };
}

/** Finds distinct horizontal text/digit row bands inside a dark-on-white grayscale image. */
export function detectRowBands(img: GrayImage, darkThreshold = 145): RowBand[] {
  const { data, width: w, height: h } = img;
  const minDarkPerRow = Math.max(2, Math.floor(w * 0.03));
  const minRowHeight = Math.max(10, Math.floor(h * 0.08));
  const bands: RowBand[] = [];
  let start = -1;

  for (let y = 0; y < h; y++) {
    let dark = 0;
    const off = y * w;
    for (let x = 0; x < w; x++) {
      if (data[off + x] < darkThreshold) dark += 1;
    }
    if (dark >= minDarkPerRow && start === -1) {
      start = y;
    } else if (dark < minDarkPerRow && start !== -1) {
      if (y - start >= minRowHeight) {
        bands.push({ y0: start, y1: y });
      }
      start = -1;
    }
  }
  if (start !== -1 && h - start >= minRowHeight) {
    bands.push({ y0: start, y1: h });
  }
  return bands;
}

/**
 * Builds multiple contrast-tuned, deskewed, border-stripped dark-on-white grayscale views of a
 * detected LED cluster + Y-aligned left fuel-label slices.
 */
export function buildLedCropVariants(buf: RgbaBuffer, box: PylonCluster): LedCropVariants {
  const { data: src, width: srcW, height: srcH } = buf;

  // For colored LED channels (red, green, amber), tighten the coarse grid box down to the
  // pixel-exact bounding box of the glowing colored LEDs so adjacent white fuel labels ("95/98")
  // and white vertical neon frame bars are completely excluded from the digits crop.
  let tx0 = box.x0;
  let ty0 = box.y0;
  let tx1 = box.x1;
  let ty1 = box.y1;
  if (box.channel !== 'white_on_dark') {
    const rawW = Math.max(1, box.x1 - box.x0);
    const rawH = Math.max(1, box.y1 - box.y0);
    const colColorCount = new Int32Array(rawW);
    const rowColorCount = new Int32Array(rawH);
    for (let y = 0; y < rawH; y++) {
      const rowOff = (box.y0 + y) * srcW * 4;
      for (let x = 0; x < rawW; x++) {
        const idx = rowOff + (box.x0 + x) * 4;
        const r = src[idx];
        const g = src[idx + 1];
        const b = src[idx + 2];
        let isColor = false;
        if (box.channel === 'red') {
          isColor = r > 150 && r - Math.max(g, b) > 58;
        } else if (box.channel === 'green') {
          isColor = g > 135 && g - Math.max(r, b) > 45;
        } else {
          isColor = r > 160 && g > 110 && Math.min(r, g) - b > 58;
        }
        if (isColor) {
          colColorCount[x] += 1;
          rowColorCount[y] += 1;
        }
      }
    }
    const minCol = Math.max(3, Math.floor(rawH * 0.04));
    const minRow = Math.max(3, Math.floor(rawW * 0.04));
    let lx = 0;
    while (lx < rawW && colColorCount[lx] < minCol) lx += 1;
    let rx = rawW - 1;
    while (rx > lx && colColorCount[rx] < minCol) rx -= 1;
    let ty = 0;
    while (ty < rawH && rowColorCount[ty] < minRow) ty += 1;
    let by = rawH - 1;
    while (by > ty && rowColorCount[by] < minRow) by -= 1;
    if (rx - lx >= 20 && by - ty >= 16) {
      tx0 = Math.max(0, box.x0 + lx - 2);
      tx1 = Math.min(srcW, box.x0 + rx + 3);
      ty0 = Math.max(0, box.y0 + ty - 2);
      ty1 = Math.min(srcH, box.y0 + by + 3);
    }
  }

  const bw = Math.max(1, tx1 - tx0);
  const bh = Math.max(1, ty1 - ty0);

  // Extract glowing core intensity per pixel (suppresses red/green/amber bloom halo while keeping hot white centers!)
  const core = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    const rowOff = (ty0 + y) * srcW * 4;
    for (let x = 0; x < bw; x++) {
      const idx = rowOff + (tx0 + x) * 4;
      const r = src[idx];
      const g = src[idx + 1];
      const b = src[idx + 2];
      if (box.channel === 'green') {
        // Pure green LED: strongly weight G while suppressing neutral white labels/borders
        const greenExcess = Math.max(0, g - b);
        core[y * bw + x] = 0.55 * g + 0.25 * r + 0.2 * Math.min(255, greenExcess * 1.4);
      } else if (box.channel === 'white_on_dark') {
        core[y * bw + x] = 0.299 * r + 0.587 * g + 0.114 * b;
      } else {
        // Red & amber LEDs: core saturates into R+G while dim red halo has very low G
        core[y * bw + x] = 0.65 * r + 0.35 * g;
      }
    }
  }

  // On colored LED crops, mask out neutral pure-white border/label columns and outer-edge white
  // fragments (clipped "Futura" letters on the left or white screw dots/neon stripes on the right).
  if (box.channel !== 'white_on_dark') {
    const edgeMargin = Math.max(6, Math.round(bw * 0.14));
    for (let x = 0; x < bw; x++) {
      let brightNeutral = 0;
      let colorGlow = 0;
      const inEdge = x < edgeMargin || x >= bw - edgeMargin;
      for (let y = 0; y < bh; y++) {
        const idx = (ty0 + y) * srcW * 4 + (tx0 + x) * 4;
        const r = src[idx];
        const g = src[idx + 1];
        const b = src[idx + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const isNeutralWhite = maxC > 160 && maxC - minC < 30;
        if (isNeutralWhite) {
          brightNeutral += 1;
          if (inEdge) core[y * bw + x] = 0;
        }
        if (
          (box.channel === 'red' && r - Math.max(g, b) > 55) ||
          (box.channel === 'green' && g - Math.max(r, b) > 45) ||
          (box.channel === 'amber' && Math.min(r, g) - b > 55)
        ) {
          colorGlow += 1;
        }
      }
      if (brightNeutral > bh * 0.16 && colorGlow < bh * 0.14) {
        for (let y = 0; y < bh; y++) {
          core[y * bw + x] = 0;
        }
      }
    }
  }

  // White-on-dark panels have crisp low-bloom strokes (occupying less area than blooming red LEDs),
  // so use tighter high-percentile bounds for white_on_dark and green LEDs.
  const isCleanLed = box.channel === 'white_on_dark';
  const stretchToDarkOnWhite = (loPct: number, hiPct: number): GrayImage => {
    const lo = percentileFloat(core, loPct);
    const hi = Math.max(lo + 1, percentileFloat(core, hiPct));
    const gray = new Uint8ClampedArray(bw * bh);
    for (let i = 0; i < core.length; i++) {
      const norm = Math.max(0, Math.min(1, (core[i] - lo) / (hi - lo)));
      gray[i] = Math.round(255 - norm * 255);
    }
    return stripVerticalBorderBars({ data: gray, width: bw, height: bh });
  };

  let digitsNormal = isCleanLed ? stretchToDarkOnWhite(72, 95) : stretchToDarkOnWhite(55, 92);
  let digitsAntiBloom = isCleanLed ? stretchToDarkOnWhite(80, 97) : stretchToDarkOnWhite(65, 95);
  let digitsDimBoost = isCleanLed ? stretchToDarkOnWhite(60, 90) : stretchToDarkOnWhite(42, 87);

  // Auto-deskew tilted one-handed shots (only rotates if row alignment improves >= 10%)
  const deskewDeg = estimateDeskewAngle(digitsNormal);
  if (deskewDeg !== 0) {
    digitsNormal = stripVerticalBorderBars(rotateGrayImage(digitsNormal, deskewDeg));
    digitsAntiBloom = stripVerticalBorderBars(rotateGrayImage(digitsAntiBloom, deskewDeg));
    digitsDimBoost = stripVerticalBorderBars(rotateGrayImage(digitsDimBoost, deskewDeg));
  }
  const digitsSmoothed = smoothGrayImage(digitsNormal);

  const rowBands = detectRowBands(digitsNormal);

  // Build adjacent left fuel-label strip (e.g. "Futura 95", "98", "D", "E85") anchored to tightened tx0
  const lblW = Math.max(24, Math.round(bw * 0.62));
  const lx0 = Math.max(0, tx0 - lblW);
  const lx1 = Math.min(srcW, tx0 + 2);
  const ly0 = ty0;
  const ly1 = ty1;
  const lw = Math.max(1, lx1 - lx0);
  const lh = Math.max(1, ly1 - ly0);

  const lum = new Float32Array(lw * lh);
  for (let y = 0; y < lh; y++) {
    const rowOff = (ly0 + y) * srcW * 4;
    for (let x = 0; x < lw; x++) {
      const idx = rowOff + (lx0 + x) * 4;
      lum[y * lw + x] = 0.299 * src[idx] + 0.587 * src[idx + 1] + 0.114 * src[idx + 2];
    }
  }
  const lLo = Math.max(95, percentileFloat(lum, 68));
  const lHi = Math.max(lLo + 15, percentileFloat(lum, 94));
  const lblGray = new Uint8ClampedArray(lw * lh);
  for (let i = 0; i < lum.length; i++) {
    const norm = Math.max(0, Math.min(1, (lum[i] - lLo) / (lHi - lLo)));
    lblGray[i] = Math.round(255 - norm * 255);
  }
  let labelsFull = stripVerticalBorderBars({ data: lblGray, width: lw, height: lh });
  if (deskewDeg !== 0) {
    labelsFull = stripVerticalBorderBars(rotateGrayImage(labelsFull, deskewDeg));
  }

  // Exact Y-aligned left label slice for each detected digit row band
  const rowLabelSlices: GrayImage[] = rowBands.map((band) => {
    const padY = Math.max(3, Math.round((band.y1 - band.y0) * 0.12));
    const sy0 = Math.max(0, band.y0 - padY);
    const sy1 = Math.min(labelsFull.height, band.y1 + padY);
    const sh = Math.max(1, sy1 - sy0);
    const slice = new Uint8ClampedArray(labelsFull.width * sh);
    for (let y = 0; y < sh; y++) {
      const srcOff = (sy0 + y) * labelsFull.width;
      slice.set(labelsFull.data.subarray(srcOff, srcOff + labelsFull.width), y * labelsFull.width);
    }
    return { data: slice, width: labelsFull.width, height: sh };
  });

  return {
    channel: box.channel,
    box,
    deskewDeg,
    digitsNormal,
    digitsSmoothed,
    digitsAntiBloom,
    digitsDimBoost,
    labelsFull,
    rowBands,
    rowLabelSlices,
  };
}

/**
 * Fast integral-image Sauvola local adaptive threshold for daytime / unevenly shaded signs.
 * Eliminates harsh sunlight/shadow gradients across printed or LCD fuel boards.
 */
export function applySauvolaThreshold(buf: RgbaBuffer, radius = 15, k = 0.22): GrayImage {
  const { data, width: w, height: h } = buf;
  const n = w * h;
  const gray = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    gray[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  }

  const stride = w + 1;
  const sum = new Float64Array(stride * (h + 1));
  const sumSq = new Float64Array(stride * (h + 1));

  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    let rowSq = 0;
    const rowIn = y * w;
    const rowCur = (y + 1) * stride;
    const rowPrev = y * stride;
    for (let x = 0; x < w; x++) {
      const v = gray[rowIn + x];
      rowSum += v;
      rowSq += v * v;
      sum[rowCur + x + 1] = sum[rowPrev + x + 1] + rowSum;
      sumSq[rowCur + x + 1] = sumSq[rowPrev + x + 1] + rowSq;
    }
  }

  const out = new Uint8ClampedArray(n);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    const r0 = y0 * stride;
    const r1 = (y1 + 1) * stride;
    const outOff = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const area = (y1 - y0 + 1) * (x1 - x0 + 1);
      const s = sum[r1 + x1 + 1] - sum[r0 + x1 + 1] - sum[r1 + x0] + sum[r0 + x0];
      const sq = sumSq[r1 + x1 + 1] - sumSq[r0 + x1 + 1] - sumSq[r1 + x0] + sumSq[r0 + x0];
      const mean = s / area;
      const variance = Math.max(0, sq / area - mean * mean);
      const std = Math.sqrt(variance);
      // Standard Sauvola threshold: T = mean * (1 + k * (std / 128 - 1))
      const thr = mean * (1 + k * (std / 128 - 1));
      out[outOff + x] = gray[outOff + x] < thr ? 0 : 255;
    }
  }

  return { data: out, width: w, height: h };
}

const SEVEN_SEG_TEMPLATES: ReadonlyArray<{ digit: string; bits: readonly number[]; onCount: number; offCount: number }> = [
  { digit: '0', bits: [1, 1, 1, 1, 1, 1, 0], onCount: 6, offCount: 1 },
  { digit: '1', bits: [0, 1, 1, 0, 0, 0, 0], onCount: 2, offCount: 5 },
  { digit: '2', bits: [1, 1, 0, 1, 1, 0, 1], onCount: 5, offCount: 2 },
  { digit: '3', bits: [1, 1, 1, 1, 0, 0, 1], onCount: 5, offCount: 2 },
  { digit: '4', bits: [0, 1, 1, 0, 0, 1, 1], onCount: 4, offCount: 3 },
  { digit: '5', bits: [1, 0, 1, 1, 0, 1, 1], onCount: 5, offCount: 2 },
  { digit: '6', bits: [1, 0, 1, 1, 1, 1, 1], onCount: 6, offCount: 1 },
  { digit: '6', bits: [0, 0, 1, 1, 1, 1, 1], onCount: 5, offCount: 2 },
  { digit: '7', bits: [1, 1, 1, 0, 0, 0, 0], onCount: 3, offCount: 4 },
  { digit: '7', bits: [1, 1, 1, 0, 0, 1, 0], onCount: 4, offCount: 3 },
  { digit: '8', bits: [1, 1, 1, 1, 1, 1, 1], onCount: 7, offCount: 0 },
  { digit: '9', bits: [1, 1, 1, 1, 0, 1, 1], onCount: 6, offCount: 1 },
  { digit: '9', bits: [1, 1, 1, 0, 0, 1, 1], onCount: 5, offCount: 2 },
];

function classifySevenSegmentGlyph(
  ink: Uint8Array,
  rowWidth: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number
): { digit: string; score: number } {
  const gw = x1 - x0;
  const gh = y1 - y0;
  const aspect = gw / Math.max(1, gh);
  // Narrow vertical stem (even with tiny top serif on Finnish Neste "1") -> "1"
  if (aspect < 0.38) {
    return { digit: '1', score: 0.94 };
  }

  const probe = (y0f: number, y1f: number, x0f: number, x1f: number): number => {
    const ya = y0 + Math.floor(y0f * gh);
    const yb = Math.max(ya + 1, y0 + Math.floor(y1f * gh));
    const xa = x0 + Math.floor(x0f * gw);
    const xb = Math.max(xa + 1, x0 + Math.floor(x1f * gw));
    let sum = 0;
    let count = 0;
    for (let y = ya; y < Math.min(y1, yb); y++) {
      const off = y * rowWidth;
      for (let x = xa; x < Math.min(x1, xb); x++) {
        sum += ink[off + x];
        count += 1;
      }
    }
    return count > 0 ? sum / count : 0;
  };

  // Canonical 7 segments: a(top), b(top-R), c(bot-R), d(bot), e(bot-L), f(top-L), g(mid)
  const raw = [
    probe(0.0, 0.18, 0.25, 0.75),
    probe(0.15, 0.45, 0.72, 1.0),
    probe(0.55, 0.85, 0.72, 1.0),
    probe(0.82, 1.0, 0.25, 0.75),
    probe(0.55, 0.85, 0.0, 0.28),
    probe(0.15, 0.45, 0.0, 0.28),
    probe(0.42, 0.58, 0.25, 0.75),
  ];
  const maxSeg = Math.max(0.35, ...raw);
  const norm = raw.map((v) => Math.min(1, v / maxSeg));

  let bestDigit = '?';
  let bestScore = -1e9;
  for (const tmpl of SEVEN_SEG_TEMPLATES) {
    let onSum = 0;
    let offSum = 0;
    for (let i = 0; i < 7; i++) {
      if (tmpl.bits[i]) onSum += norm[i];
      else offSum += norm[i];
    }
    const onAvg = onSum / tmpl.onCount;
    const offAvg = tmpl.offCount > 0 ? offSum / tmpl.offCount : 0;
    const score = onAvg - 1.15 * offAvg;
    if (score > bestScore) {
      bestScore = score;
      bestDigit = tmpl.digit;
    }
  }
  return { digit: bestDigit, score: bestScore };
}

/**
 * Pure-JS 7-segment LED row reader (<2ms, zero downloads).
 * Extracts slot-aligned Finnish 4-digit fuel prices (e.g. 2.044, 2.144, 2.374) directly from a
 * cropped dark-on-white LED image, emitting a slot value only when all 4 digits classify with high
 * geometric confidence so it strengthens Tesseract consensus without injecting false positives.
 */
export function readSevenSegmentPriceSlots(
  img: GrayImage,
  darkThreshold = 68,
  minPrice = 0.8,
  maxPrice = 2.95
): Array<number | null> {
  const { data, width: w, height: h } = img;
  if (w < 24 || h < 20) return [];

  const ink = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) {
    ink[i] = data[i] < darkThreshold ? 1 : 0;
  }

  // Split into horizontal price rows
  const minRowInk = Math.max(3, Math.floor(w * 0.03));
  const minRowH = Math.max(12, Math.floor(h * 0.1));
  const rows: RowBand[] = [];
  let rStart = -1;
  for (let y = 0; y < h; y++) {
    let cnt = 0;
    const off = y * w;
    for (let x = 0; x < w; x++) cnt += ink[off + x];
    if (cnt >= minRowInk && rStart === -1) rStart = y;
    else if (cnt < minRowInk && rStart !== -1) {
      if (y - rStart >= minRowH) rows.push({ y0: rStart, y1: y });
      rStart = -1;
    }
  }
  if (rStart !== -1 && h - rStart >= minRowH) rows.push({ y0: rStart, y1: h });
  if (rows.length === 0) return [];

  const slots: Array<number | null> = [];
  for (const band of rows) {
    const rh = band.y1 - band.y0;
    const colCnt = new Int32Array(w);
    for (let y = band.y0; y < band.y1; y++) {
      const off = y * w;
      for (let x = 0; x < w; x++) colCnt[x] += ink[off + x];
    }

    // Group occupied x-columns into digit spans
    const rawSpans: Array<[number, number]> = [];
    let gs = -1;
    for (let x = 0; x < w; x++) {
      if (colCnt[x] >= 1 && gs === -1) gs = x;
      else if (colCnt[x] < 1 && gs !== -1) {
        rawSpans.push([gs, x]);
        gs = -1;
      }
    }
    if (gs !== -1) rawSpans.push([gs, w]);

    // Merge tiny sub-digit bezel gaps (<= 8% of row height) if combined width fits a single digit
    const maxGap = Math.max(2, Math.floor(rh * 0.08));
    const maxDigitW = rh * 0.72;
    const spans: Array<[number, number]> = [];
    for (const sp of rawSpans) {
      const prev = spans[spans.length - 1];
      if (prev && sp[0] - prev[1] <= maxGap && sp[1] - prev[0] <= maxDigitW) {
        prev[1] = sp[1];
      } else {
        spans.push([sp[0], sp[1]]);
      }
    }

    // Classify tall glyphs (skipping decimal dots and tiny outer border specks)
    const digits: Array<{ digit: string; score: number; x0: number; x1: number }> = [];
    for (const [gx0, gx1] of spans) {
      let minY = band.y1;
      let maxY = band.y0;
      for (let y = band.y0; y < band.y1; y++) {
        const off = y * w;
        for (let x = gx0; x < gx1; x++) {
          if (ink[off + x]) {
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const ghl = maxY - minY + 1;
      const gwl = gx1 - gx0;
      // Ignore small decimal dots and thin 1-2px border hairlines
      if (ghl < rh * 0.65 || gwl < 2) continue;
      // Ignore excessively wide merged blobs (> 0.85 * row height)
      if (gwl > rh * 0.85) continue;
      const res = classifySevenSegmentGlyph(ink, w, gx0, gx1, minY, maxY + 1);
      digits.push({ ...res, x0: gx0, x1: gx1 });
    }

    // If a stray right-edge neon line created a 5th narrow "1" at the far right, drop it
    if (digits.length === 5 && digits[4].digit === '1' && digits[4].x1 - digits[4].x0 < rh * 0.22) {
      digits.pop();
    }

    if (digits.length === 4) {
      const avgScore = digits.reduce((acc, d) => acc + d.score, 0) / 4;
      const minScore = Math.min(...digits.map((d) => d.score));
      const str = digits.map((d) => d.digit).join('');
      const val = Number.parseInt(str, 10) / 1000;
      if (avgScore >= 0.64 && minScore >= 0.5 && val >= minPrice && val <= maxPrice) {
        slots.push(Number(val.toFixed(3)));
        continue;
      }
    }
    slots.push(null);
  }

  return slots;
}
