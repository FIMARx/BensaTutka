/**
 * Pure-pixel computer vision helpers for offline gas station pylon OCR.
 * Operates on raw RGBA buffers (zero DOM dependency) so every algorithm is fast,
 * deterministic, and directly unit-testable.
 *
 * Handles:
 *  - Red / orange LEDs (Neste, St1, SEO, Teboil, OKQ8, Ingo) with yellow-pylon suppression
 *  - Green LEDs (ABC, Gasum, Neste MY D companion row)
 *  - Amber / yellow LEDs (St1, ABC, Shell)
 *  - White LEDs on dark panels (modern Neste Express, St1, ABC, Preem)
 *  - Shaded / uneven daytime printed signs via Sauvola local adaptive thresholding
 *  - Projection-variance deskewing (±10° one-handed car shots) with co-rotated labels
 *  - Per-row contrast normalization & horizontal foreshortening recovery (side-angle shots)
 *  - Connected-component 7-segment LED reader with decimal-dot & superscript 1/10th-cent support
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
  /** Adjacent left fuel-label strip (e.g. "Futura 95", "98", "D", "Mpö"), co-rotated & border-stripped. */
  labelsFull: GrayImage;
  /** Detected horizontal digit row bands inside the cropped box (for exact Y-aligned label pairing). */
  rowBands: RowBand[];
  /** Individual Y-aligned label slices corresponding 1:1 with `rowBands`. */
  rowLabelSlices: GrayImage[];
  /** True when a 2-digit-integer decimal (e.g. Swedish 14.99 SEK) was detected geometrically. */
  foreignDecimalDetected?: boolean;
}

export interface SevenSegmentReadResult {
  slots: Array<number | null>;
  confidences: number[];
  foreignDecimalRows: number;
}

export function percentileFloat(values: Float32Array, p: number): number {
  if (values.length === 0) return 0;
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
        on = r > 145 && r - Math.max(g, b) > 52;
      } else if (channel === 'green') {
        on = g > 135 && g - Math.max(r, b) > 40;
      } else if (channel === 'amber') {
        on = 0.55 * r + 0.45 * g > 165 && Math.min(r, g) - b > 50;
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
 * channels, ranked by pixel mass × stroke-transition texture × dark-recess LED geometry so real
 * price boards beat solid painted logos, banners, skies, and glare.
 */
export function findPylonLedClusters(buf: RgbaBuffer, maxCandidates = 5): PylonCluster[] {
  const { data, width: w, height: h } = buf;
  if (w < 48 || h < 48) return [];

  const cell = Math.max(8, Math.min(18, Math.floor(Math.min(w, h) / 55)));
  const gw = Math.ceil(w / cell);
  const gh = Math.ceil(h / cell);
  const cellArea = cell * cell;
  const minCellPixels = Math.max(5, Math.floor(cellArea * 0.04));
  const maxBoxArea = w * h * 0.45;

  // Precompute true dark recessed background (all RGB channels dark — never bright pure red!)
  // and neutral bright white counts per grid cell.
  const darkBg = new Int32Array(gw * gh);
  const brightWhite = new Int32Array(gw * gh);
  for (let y = 0; y < h; y++) {
    const gy = Math.floor(y / cell) * gw;
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) {
      const idx = rowOff + x * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const cIdx = gy + Math.floor(x / cell);
      if (maxC < 108) {
        darkBg[cIdx] += 1;
      } else if (lum > 185 && maxC - minC < 65) {
        brightWhite[cIdx] += 1;
      }
    }
  }

  const neighborhoodDarkFrac = (cx: number, cy: number): number => {
    let darkSum = 0;
    let totalCells = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= gh) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        if (nx < 0 || nx >= gw) continue;
        darkSum += darkBg[ny * gw + nx];
        totalCells += 1;
      }
    }
    return totalCells > 0 ? darkSum / (totalCells * cellArea) : 0;
  };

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

        const pushSubCluster = (minGX: number, maxGX: number, minGY: number, maxGY: number) => {
          const x0 = minGX * cell;
          const y0 = minGY * cell;
          const x1 = Math.min(w, (maxGX + 1) * cell);
          const y1 = Math.min(h, (maxGY + 1) * cell);
          const bw = x1 - x0;
          const bh = y1 - y0;
          const area = bw * bh;
          if (bw < 24 || bh < 20 || area > maxBoxArea) return;
          const aspect = bw / bh;
          if (aspect < 0.22 || aspect > 3.8) return;
          let subPix = 0;
          for (let gy = minGY; gy <= maxGY; gy++) {
            for (let gx = minGX; gx <= maxGX; gx++) {
              const idx = gy * gw + gx;
              if (grid[idx] >= minPixPerCell) subPix += grid[idx];
            }
          }
          if (subPix < 150) return;

          const transitionDensity = measureStrokeTransitionDensity(buf, x0, y0, x1, y1, channel);
          if (transitionDensity < 0.015) return;

          const fillDensity = subPix / Math.max(1, area);
          const solidPenalty = channel !== 'white_on_dark' && fillDensity > 0.72 ? 0.35 : 1.0;
          const channelPrior = channel === 'white_on_dark' ? 0.42 : 1.0;
          const shapeBonus = aspect >= 0.32 && aspect <= 1.85 ? 1.35 : 1.0;
          const score =
            subPix *
            Math.min(1.6, fillDensity * 3.5) *
            Math.min(3.8, 0.35 + transitionDensity * 20) *
            channelPrior *
            solidPenalty *
            shapeBonus;

          candidates.push({ channel, x0, y0, x1, y1, pixels: subPix, score });
        };

        // Split tall colored components across thin horizontal necks (e.g. a thin red pylon side-stripe
        // connecting a top TEBOIL logo banner to the price LED panel underneath) and trim narrow pole reflections.
        const gRows = maxY - minY + 1;
        const gCols = maxX - minX + 1;
        if (channel !== 'white_on_dark' && gRows >= 12 && gRows > gCols * 1.15) {
          const rowActive = new Int32Array(gRows);
          const rowMinX = new Int32Array(gRows).fill(maxX);
          const rowMaxX = new Int32Array(gRows).fill(minX);
          let maxRowActive = 0;
          for (let ry = 0; ry < gRows; ry++) {
            const gy = minY + ry;
            let cnt = 0;
            for (let gx = minX; gx <= maxX; gx++) {
              if (grid[gy * gw + gx] >= minPixPerCell) {
                cnt += 1;
                if (gx < rowMinX[ry]) rowMinX[ry] = gx;
                if (gx > rowMaxX[ry]) rowMaxX[ry] = gx;
              }
            }
            rowActive[ry] = cnt;
            if (cnt > maxRowActive) maxRowActive = cnt;
          }
          const neckLimit = Math.max(2, Math.floor(maxRowActive * 0.36));
          // Find dense vertical segments separated by >= 2 thin neck rows
          const segs: Array<[number, number]> = [];
          let segStart = -1;
          let neckRun = 0;
          for (let ry = 0; ry < gRows; ry++) {
            if (rowActive[ry] > neckLimit) {
              if (segStart === -1) segStart = ry;
              neckRun = 0;
            } else if (segStart !== -1) {
              neckRun += 1;
              if (neckRun >= 2) {
                const segEnd = ry - neckRun;
                if (segEnd - segStart + 1 >= 3) segs.push([segStart, segEnd]);
                segStart = -1;
                neckRun = 0;
              }
            }
          }
          if (segStart !== -1) {
            const segEnd = gRows - 1 - neckRun;
            if (segEnd - segStart + 1 >= 3) segs.push([segStart, segEnd]);
          }
          if (segs.length >= 2 || (segs.length === 1 && segs[0][1] - segs[0][0] + 1 < gRows - 3)) {
            for (const [sa, sb] of segs) {
              let sx0 = maxX;
              let sx1 = minX;
              for (let ry = sa; ry <= sb; ry++) {
                if (rowActive[ry] > 0) {
                  if (rowMinX[ry] < sx0) sx0 = rowMinX[ry];
                  if (rowMaxX[ry] > sx1) sx1 = rowMaxX[ry];
                }
              }
              if (sx1 >= sx0) pushSubCluster(sx0, sx1, minY + sa, minY + sb);
            }
            continue;
          }
        }

        pushSubCluster(minX, maxX, minY, maxY);
      }
    }
  };

  // 1. Colored LED channels (red/orange, green, amber) — exclude yellow/gold paint & solid painted banners
  for (const channel of coloredChannels) {
    const rawGrid = new Int32Array(gw * gh);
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
          // True red/orange-red LED stroke: excludes yellow/gold (G/R>0.50) AND matte orange
          // painted pylons like Ingo (R<248, G/R>0.38, G-B>45), while keeping bright red/orange LEDs.
          const isYellowOrOrangePaint =
            (g > r * 0.50 && g - b > 45) || (r < 248 && g > r * 0.38 && g - b > 45);
          hit = r > 118 && r - Math.max(g, b) > 52 && !isYellowOrOrangePaint;
        } else if (channel === 'green') {
          hit = g > 135 && g - Math.max(r, b) > 42;
        } else {
          hit = r > 165 && g > 115 && Math.min(r, g) - b > 58;
        }
        if (hit) rawGrid[gy + Math.floor(x / cell)] += 1;
      }
    }

    // Filter out white-on-color painted logo headers (e.g. bright white TEBOIL letters on solid red banner)
    // without ever deleting pure glowing red night-bloom LED cells.
    const grid = new Int32Array(gw * gh);
    for (let cy = 0; cy < gh; cy++) {
      for (let cx = 0; cx < gw; cx++) {
        const i = cy * gw + cx;
        if (rawGrid[i] < minCellPixels) continue;
        const colorFrac = rawGrid[i] / cellArea;
        const darkFrac = darkBg[i] / cellArea;
        const whiteFrac = brightWhite[i] / cellArea;
        const nearDark = neighborhoodDarkFrac(cx, cy);
        const isSolidLogo =
          (whiteFrac > 0.14 && colorFrac + whiteFrac > 0.68 && darkFrac < 0.04 && nearDark < 0.04) ||
          (channel !== 'red' && colorFrac > 0.85 && darkFrac < 0.02 && nearDark < 0.05);
        if (!isSolidLogo) {
          grid[i] = rawGrid[i];
        }
      }
    }
    extractGridComponents(grid, channel, minCellPixels);
  }

  // 2. White / cool-white LED digits on a dark pylon panel (bimodal bright + dark cell texture)
  const whiteTextGrid = new Int32Array(gw * gh);
  for (let i = 0; i < whiteTextGrid.length; i++) {
    const brightFrac = brightWhite[i] / cellArea;
    const darkFrac = darkBg[i] / cellArea;
    if (brightFrac >= 0.05 && brightFrac <= 0.58 && darkFrac >= 0.28) {
      whiteTextGrid[i] = brightWhite[i];
    }
  }
  extractGridComponents(whiteTextGrid, 'white_on_dark', Math.max(6, Math.floor(cellArea * 0.05)));

  // Merge same-row horizontal splits first (e.g. "1.6  18" split by a wide digit gap),
  // then merge vertically stacked same-channel price rows into one unified multi-row price panel.
  const mergedCandidates: PylonCluster[] = [];
  const byChannel = new Map<LedChannel, PylonCluster[]>();
  for (const c of candidates) {
    const list = byChannel.get(c.channel) ?? [];
    list.push(c);
    byChannel.set(c.channel, list);
  }
  for (const [channel, rawGroup] of byChannel.entries()) {
    // Pass A: horizontal same-row merge
    rawGroup.sort((a, b) => a.x0 - b.x0);
    const hUsed = new Uint8Array(rawGroup.length);
    const group: PylonCluster[] = [];
    for (let i = 0; i < rawGroup.length; i++) {
      if (hUsed[i]) continue;
      hUsed[i] = 1;
      let cur = { ...rawGroup[i] };
      let hChanged = true;
      while (hChanged) {
        hChanged = false;
        const curH = cur.y1 - cur.y0;
        for (let j = 0; j < rawGroup.length; j++) {
          if (hUsed[j]) continue;
          const other = rawGroup[j];
          const otherH = other.y1 - other.y0;
          if (Math.min(curH, otherH) / Math.max(1, Math.max(curH, otherH)) < 0.55) continue;
          const overlapY = Math.min(cur.y1, other.y1) - Math.max(cur.y0, other.y0);
          if (overlapY < Math.min(curH, otherH) * 0.55) continue;
          const hGap = Math.max(0, Math.max(other.x0 - cur.x1, cur.x0 - other.x1));
          if (hGap > Math.max(cell * 2.5, Math.max(curH, otherH) * 0.85)) continue;
          const nx0 = Math.min(cur.x0, other.x0);
          const ny0 = Math.min(cur.y0, other.y0);
          const nx1 = Math.max(cur.x1, other.x1);
          const ny1 = Math.max(cur.y1, other.y1);
          if ((nx1 - nx0) / Math.max(1, ny1 - ny0) > 4.2) continue;
          hUsed[j] = 1;
          cur = {
            channel,
            x0: nx0,
            y0: ny0,
            x1: nx1,
            y1: ny1,
            pixels: cur.pixels + other.pixels,
            score: cur.score + other.score,
          };
          hChanged = true;
        }
      }
      group.push(cur);
    }

    // Pass B: vertical row-stack merge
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
          // Rows of the same pylon have matching widths and strong horizontal alignment
          const widthRatio = Math.min(curW, otherW) / Math.max(1, Math.max(curW, otherW));
          if (widthRatio < 0.62) continue;
          const overlapX = Math.min(cur.x1, other.x1) - Math.max(cur.x0, other.x0);
          const overlapRatio = overlapX / Math.max(1, Math.min(curW, otherW));
          if (overlapRatio < 0.52) continue;
          const tightlyAligned = widthRatio >= 0.85 && overlapRatio >= 0.85;
          // Do not fuse a distant top logo banner onto an already-complete multi-row price panel,
          // while still allowing equal-width stacked rows or 2-row + 2-row halves of a pylon to join.
          const curH = cur.y1 - cur.y0;
          const vGap = Math.max(0, Math.max(other.y0 - cur.y1, cur.y0 - other.y1));
          const alreadyMultiRow = curH / Math.max(1, curW) > 0.68 || otherH / Math.max(1, otherW) > 0.68;
          if (alreadyMultiRow && !tightlyAligned && vGap > Math.max(cell * 2.5, Math.min(curH, otherH) * 0.25)) {
            continue;
          }
          // Keep gaps tight enough that separate pylons / collage tiles do not fuse, while allowing
          // cleanly column-aligned wide-spaced rows (e.g. modern white-on-dark 3-row pylons).
          const refH = Math.min(curRowH, otherH);
          const maxGap = Math.max(cell * 2.5, refH * (tightlyAligned ? 1.45 : 1.15));
          if (vGap > maxGap) continue;
          const nx0 = Math.min(cur.x0, other.x0);
          const ny0 = Math.min(cur.y0, other.y0);
          const nx1 = Math.max(cur.x1, other.x1);
          const ny1 = Math.max(cur.y1, other.y1);
          const newW = nx1 - nx0;
          const newH = ny1 - ny0;
          if (newW * newH > maxBoxArea) continue;
          if (newH / Math.max(1, newW) > 3.35) continue;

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
      if (mergedCount >= 2) {
        cur.score *= 1 + Math.min(mergedCount, 4) * 0.45;
      }
      mergedCandidates.push(cur);
    }
  }

  mergedCandidates.sort((a, b) => b.score - a.score);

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

/** Horizontally rescales a grayscale image (used to un-squish foreshortened oblique-angle pylons). */
function stretchGrayImageX(img: GrayImage, scaleX: number): GrayImage {
  if (Math.abs(scaleX - 1) < 0.05) return img;
  const { data, width: w, height: h } = img;
  const newW = Math.max(w, Math.round(w * scaleX));
  const out = new Uint8ClampedArray(newW * h);
  for (let y = 0; y < h; y++) {
    const srcRow = y * w;
    const dstRow = y * newW;
    for (let x = 0; x < newW; x++) {
      const sx = (x / Math.max(1, newW - 1)) * (w - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(w - 1, x0 + 1);
      const f = sx - x0;
      out[dstRow + x] = Math.round(data[srcRow + x0] * (1 - f) + data[srcRow + x1] * f);
    }
  }
  return { data: out, width: newW, height: h };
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

  const zeroScore = scoreAngle(0);
  let bestAngle = 0;
  let bestScore = zeroScore;
  for (let deg = -10; deg <= 10; deg += 1) {
    if (deg === 0) continue;
    const sc = scoreAngle(deg);
    if (sc > bestScore) {
      bestScore = sc;
      bestAngle = deg;
    }
  }
  const minRatio = Math.abs(bestAngle) >= 4 ? 1.18 : 1.15;
  return Math.abs(bestAngle) >= 3 && bestScore > zeroScore * minRatio ? bestAngle : 0;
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
 * Strips solid continuous vertical neon frame bars AND thin continuous horizontal bezel dividers
 * (spanning >= 72% of the digit box width with height <= 3px, e.g. yellow St1 row dividers).
 */
function stripVerticalBorderBars(img: GrayImage, darkThreshold = 150, minContinuousRun = 0.78): GrayImage {
  const { data, width: w, height: h } = img;
  const out = new Uint8ClampedArray(data);
  const runLimit = h * minContinuousRun;
  const edgeZone = Math.max(3, Math.floor(w * 0.07));
  for (let x = 0; x < w; x++) {
    let run = 0;
    let maxRun = 0;
    let totalDark = 0;
    for (let y = 0; y < h; y++) {
      if (out[y * w + x] < darkThreshold) {
        run += 1;
        totalDark += 1;
        if (run > maxRun) maxRun = run;
      } else {
        run = 0;
      }
    }
    const isOuterBezel = (x < edgeZone || x >= w - edgeZone) && (maxRun >= h * 0.38 || totalDark >= h * 0.58);
    if (maxRun >= runLimit || isOuterBezel) {
      for (let y = 0; y < h; y++) {
        out[y * w + x] = 255;
      }
    }
  }
  // Also strip thin horizontal plastic divider lines between price windows
  const hRunLimit = w * 0.55;
  const isHorizLine = new Uint8Array(h);
  for (let y = 0; y < h; y++) {
    let run = 0;
    let maxRun = 0;
    const off = y * w;
    for (let x = 0; x < w; x++) {
      if (out[off + x] < darkThreshold) {
        run += 1;
        if (run > maxRun) maxRun = run;
      } else {
        run = 0;
      }
    }
    if (maxRun >= hRunLimit) isHorizLine[y] = 1;
  }
  for (let y = 0; y < h; ) {
    if (!isHorizLine[y]) {
      y += 1;
      continue;
    }
    let end = y;
    while (end < h && isHorizLine[end]) end += 1;
    if (end - y <= Math.max(3, Math.floor(h * 0.045))) {
      for (let ry = y; ry < end; ry++) {
        out.fill(255, ry * w, (ry + 1) * w);
      }
    }
    y = end;
  }
  return { data: out, width: w, height: h };
}

/** Bilinear 2D upscale for low-resolution LED crops (e.g. far-away shots or small screenshots). */
function resizeGrayImage(img: GrayImage, scale: number): GrayImage {
  if (Math.abs(scale - 1) < 0.05) return img;
  const { data, width: w, height: h } = img;
  const nw = Math.max(1, Math.round(w * scale));
  const nh = Math.max(1, Math.round(h * scale));
  const out = new Uint8ClampedArray(nw * nh);
  for (let y = 0; y < nh; y++) {
    const sy = (y / Math.max(1, nh - 1)) * (h - 1);
    const y0 = Math.floor(sy);
    const y1 = Math.min(h - 1, y0 + 1);
    const fy = sy - y0;
    const rowOff = y * nw;
    for (let x = 0; x < nw; x++) {
      const sx = (x / Math.max(1, nw - 1)) * (w - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(w - 1, x0 + 1);
      const fx = sx - x0;
      const v00 = data[y0 * w + x0];
      const v10 = data[y0 * w + x1];
      const v01 = data[y1 * w + x0];
      const v11 = data[y1 * w + x1];
      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      out[rowOff + x] = Math.round(top + (bot - top) * fy);
    }
  }
  return { data: out, width: nw, height: nh };
}

/** Finds distinct horizontal text/digit row bands inside a dark-on-white grayscale image. */
export function detectRowBands(img: GrayImage, darkThreshold = 165): RowBand[] {
  const { data, width: w, height: h } = img;
  const minDarkPerRow = Math.max(2, Math.floor(w * 0.035));
  const minRowHeight = Math.max(8, Math.floor(h * 0.08));

  const scanAt = (thr: number): RowBand[] => {
    const bands: RowBand[] = [];
    let start = -1;
    for (let y = 0; y < h; y++) {
      let dark = 0;
      const off = y * w;
      for (let x = 0; x < w; x++) {
        if (data[off + x] < thr) dark += 1;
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
  };

  let bands = scanAt(darkThreshold);
  // If soft glow fused multiple rows into 1 giant band, retry with a firmer ink cutoff
  if (bands.length === 1 && bands[0].y1 - bands[0].y0 > h * 0.65 && darkThreshold > 110) {
    const firmer = scanAt(110);
    if (firmer.length >= 2) bands = firmer;
  }
  return bands;
}

/** Normalizes contrast inside each individual row band so dimmer bottom rows at dusk stay sharp. */
function normalizeRowBandContrast(img: GrayImage, bands: RowBand[]): GrayImage {
  if (bands.length < 2) return img;
  const { data, width: w, height: h } = img;
  const out = new Uint8ClampedArray(data);
  for (const band of bands) {
    const bh = band.y1 - band.y0;
    const vals = new Float32Array(w * bh);
    let idx = 0;
    for (let y = band.y0; y < band.y1; y++) {
      const off = y * w;
      for (let x = 0; x < w; x++) vals[idx++] = data[off + x];
    }
    const darkInk = percentileFloat(vals, 4);
    const bgWhite = percentileFloat(vals, 85);
    // Only boost rows that are noticeably washed out / dimmer than pure black
    if (darkInk > 35 && bgWhite - darkInk >= 30) {
      const lo = darkInk;
      const hi = Math.max(lo + 20, Math.min(255, bgWhite));
      for (let y = band.y0; y < band.y1; y++) {
        const off = y * w;
        for (let x = 0; x < w; x++) {
          const v = data[off + x];
          out[off + x] = Math.round(Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 255);
        }
      }
    }
  }
  return { data: out, width: w, height: h };
}

/** Estimates horizontal foreshortening stretch factor when a pylon is shot from an oblique side angle. */
function computeForeshorteningStretchX(img: GrayImage, bands: RowBand[]): number {
  if (bands.length < 2) return 1;
  const { data, width: w } = img;
  const ratios: number[] = [];
  for (const band of bands) {
    const rh = band.y1 - band.y0;
    if (rh < 10) continue;
    let minX = w;
    let maxX = -1;
    for (let y = band.y0; y < band.y1; y++) {
      const off = y * w;
      for (let x = 0; x < w; x++) {
        if (data[off + x] < 145) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (maxX > minX) {
      ratios.push((maxX - minX + 1) / rh);
    }
  }
  if (ratios.length < 2) return 1;
  ratios.sort((a, b) => a - b);
  const med = ratios[Math.floor(ratios.length / 2)];
  // Normal 4-digit Finnish price width/height is ~2.2–2.9; stretch sharply foreshortened side views
  if (med >= 0.72 && med < 1.82) {
    return Math.min(2.15, 2.25 / med);
  }
  return 1;
}

/**
 * Builds multiple contrast-tuned, deskewed, border-stripped dark-on-white grayscale views of a
 * detected LED cluster + co-rotated, sky-trimmed, Y-aligned left fuel-label slices.
 */
export function buildLedCropVariants(buf: RgbaBuffer, box: PylonCluster): LedCropVariants {
  const { data: src, width: srcW, height: srcH } = buf;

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
          const isYellowOrOrangePaint =
            (g > r * 0.50 && g - b > 45) || (r < 248 && g > r * 0.38 && g - b > 45);
          isColor = r > 118 && r - Math.max(g, b) > 52 && !isYellowOrOrangePaint;
        } else if (box.channel === 'green') {
          isColor = g > 135 && g - Math.max(r, b) > 42;
        } else {
          isColor = r > 160 && g > 110 && Math.min(r, g) - b > 58;
        }
        if (isColor) {
          colColorCount[x] += 1;
          rowColorCount[y] += 1;
        }
      }
    }
    const minCol = Math.max(2, Math.floor(rawH * 0.015));
    const minRow = Math.max(2, Math.floor(rawW * 0.02));
    let lx = 0;
    while (lx < rawW && colColorCount[lx] < minCol) lx += 1;
    let rx = rawW - 1;
    while (rx > lx && colColorCount[rx] < minCol) rx -= 1;
    let ty = 0;
    while (ty < rawH && rowColorCount[ty] < minRow) ty += 1;
    let by = rawH - 1;
    while (by > ty && rowColorCount[by] < minRow) by -= 1;
    if (rx - lx >= 18 && by - ty >= 14) {
      const padX = Math.max(2, Math.round((rx - lx) * 0.04));
      const padY = Math.max(2, Math.round((by - ty) * 0.04));
      tx0 = Math.max(0, box.x0 + lx - padX);
      tx1 = Math.min(srcW, box.x0 + rx + 1 + padX);
      ty0 = Math.max(0, box.y0 + ty - padY);
      ty1 = Math.min(srcH, box.y0 + by + 1 + padY);
    }
  }

  const bw = Math.max(1, tx1 - tx0);
  const bh = Math.max(1, ty1 - ty0);

  // Extract glowing core intensity per pixel, cleanly suppressing yellow painted St1 surrounds
  const core = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    const rowOff = (ty0 + y) * srcW * 4;
    for (let x = 0; x < bw; x++) {
      const idx = rowOff + (tx0 + x) * 4;
      const r = src[idx];
      const g = src[idx + 1];
      const b = src[idx + 2];
      if (box.channel === 'green') {
        const greenExcess = Math.max(0, g - b);
        core[y * bw + x] = 0.55 * g + 0.25 * r + 0.2 * Math.min(255, greenExcess * 1.4);
      } else if (box.channel === 'white_on_dark') {
        core[y * bw + x] = 0.299 * r + 0.587 * g + 0.114 * b;
      } else if (box.channel === 'red') {
        // Suppress daytime/dusk yellow pylon paint (G/R > 0.54, low B, R < 225) AND pure white
        // printed fuel labels / neutral gray background reflections, keeping a smooth monotonic
        // core (0.65*R + 0.35*G) on all real red LEDs & dim dusk red strokes.
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const isYellowPaint = r < 225 && g > r * 0.54 && g - b > 35;
        const isWhitePrintedText =
          (minC > 165 && maxC - minC < 45) ||
          (maxC > 110 && maxC - minC < 34) ||
          (maxC > 75 && maxC < 120 && maxC - minC < 18);
        core[y * bw + x] = isYellowPaint || isWhitePrintedText ? 0 : 0.65 * r + 0.35 * g;
      } else {
        core[y * bw + x] = 0.65 * r + 0.35 * g;
      }
    }
  }

  // For red LEDs, re-tighten the crop strictly around saturated red LED pixels (ignoring white
  // labels, anti-aliased white stripes, narrow corner logos like [LUK], and isolated left edge trims).
  let activeX0 = 0;
  let activeY0 = 0;
  let activeX1 = bw;
  let activeY1 = bh;
  if (box.channel === 'red' && bw >= 32 && bh >= 32) {
    const cPeak = percentileFloat(core, 97);
    // Wide boxes (>= 130px) may include adjacent illuminated label panels under dim ambient red
    // night glow; use a firmer 0.62*peak cutoff there while keeping 0.42*peak on compact crops so
    // dimmer edge digits are never shaved.
    const brightLedCut = Math.max(70, cPeak * (bw >= 130 ? 0.62 : 0.42));
    const isSatRed = new Uint8Array(bw * bh);
    const rowCnt = new Int32Array(bh);
    const rowMinX = new Int32Array(bh).fill(bw);
    const rowMaxX = new Int32Array(bh).fill(-1);
    let maxRowSpan = 0;
    for (let y = 0; y < bh; y++) {
      const srcRowOff = (ty0 + y) * srcW * 4;
      const cRowOff = y * bw;
      for (let x = 0; x < bw; x++) {
        const idx = srcRowOff + (tx0 + x) * 4;
        const r = src[idx];
        const g = src[idx + 1];
        const b = src[idx + 2];
        // Bright glowing red LED strokes (ignores dim ambient red panel glow around white labels!)
        if (
          core[cRowOff + x] >= brightLedCut &&
          r > 130 &&
          r - Math.max(g, b) > 55 &&
          r - b > 65 &&
          !(g > r * 0.38 && g - b > 45)
        ) {
          isSatRed[cRowOff + x] = 1;
          rowCnt[y] += 1;
          if (x < rowMinX[y]) rowMinX[y] = x;
          if (x > rowMaxX[y]) rowMaxX[y] = x;
        }
      }
      const span = rowMaxX[y] >= rowMinX[y] ? rowMaxX[y] - rowMinX[y] + 1 : 0;
      if (span > maxRowSpan && rowCnt[y] >= Math.max(4, Math.floor(bw * 0.10))) {
        maxRowSpan = span;
      }
    }
    const minRowInk = Math.max(4, Math.floor(maxRowSpan * 0.16));
    let ty = 0;
    while (ty < bh && (rowCnt[ty] < minRowInk || rowMaxX[ty] - rowMinX[ty] + 1 < maxRowSpan * 0.42)) ty += 1;
    let by = bh - 1;
    while (by > ty && (rowCnt[by] < minRowInk || rowMaxX[by] - rowMinX[by] + 1 < maxRowSpan * 0.42)) by -= 1;

    // Drop any isolated narrow corner logo band at the very top (e.g. [LUK] separated by >= 5px gap)
    if (by - ty >= 40) {
      let gapStart = -1;
      let topEnd = -1;
      const scanLimit = ty + Math.floor((by - ty) * 0.35);
      for (let y = ty; y <= scanLimit; y++) {
        if (rowCnt[y] < Math.max(3, Math.floor(minRowInk * 0.5))) {
          if (gapStart === -1) gapStart = y;
        } else if (gapStart !== -1) {
          if (y - gapStart >= 5) {
            let topMaxSpan = 0;
            for (let k = ty; k < gapStart; k++) {
              const sp = rowMaxX[k] >= rowMinX[k] ? rowMaxX[k] - rowMinX[k] + 1 : 0;
              if (sp > topMaxSpan) topMaxSpan = sp;
            }
            if (topMaxSpan < maxRowSpan * 0.65) {
              topEnd = y;
            }
          }
          gapStart = -1;
        }
      }
      if (topEnd > ty && by - topEnd >= 24) ty = topEnd;
    }

    // Compute horizontal column projection inside [ty..by] and pick the widest main horizontal block
    // (automatically drops any thin red side-edge pylon trim separated from the digits by the white label gap!).
    const colCnt = new Int32Array(bw);
    for (let y = ty; y <= by; y++) {
      const cRowOff = y * bw;
      for (let x = 0; x < bw; x++) {
        if (isSatRed[cRowOff + x]) colCnt[x] += 1;
      }
    }
    const minC = Math.max(3, Math.floor((by - ty + 1) * 0.04));
    const maxEmptyColGap = Math.max(10, Math.floor(bw * 0.14));
    let bestLX = 0;
    let bestRX = bw - 1;
    let bestMass = -1;
    let curStart = -1;
    let curEnd = -1;
    let curMass = 0;
    let emptyRun = 0;
    for (let x = 0; x < bw; x++) {
      if (colCnt[x] >= minC) {
        if (curStart === -1) curStart = x;
        curEnd = x;
        curMass += colCnt[x];
        emptyRun = 0;
      } else if (curStart !== -1) {
        emptyRun += 1;
        if (emptyRun > maxEmptyColGap) {
          if (curMass > bestMass) {
            bestMass = curMass;
            bestLX = curStart;
            bestRX = curEnd;
          }
          curStart = -1;
          curEnd = -1;
          curMass = 0;
          emptyRun = 0;
        }
      }
    }
    if (curStart !== -1 && curMass > bestMass) {
      bestMass = curMass;
      bestLX = curStart;
      bestRX = curEnd;
    }

    // Refine Y bounds strictly inside the dominant horizontal digit block [bestLX..bestRX]
    // (drops any corner logo like [LUK] or far-left trim that sat outside [bestLX..bestRX]!)
    if (bestMass > 0 && bestRX - bestLX >= 20) {
      const subSpanW = bestRX - bestLX + 1;
      const subMinR = Math.max(3, Math.floor(subSpanW * 0.14));
      let rty = ty;
      while (rty < by) {
        let rc = 0;
        const off = rty * bw;
        for (let x = bestLX; x <= bestRX; x++) rc += isSatRed[off + x];
        if (rc >= subMinR) break;
        rty += 1;
      }
      let rby = by;
      while (rby > rty) {
        let rc = 0;
        const off = rby * bw;
        for (let x = bestLX; x <= bestRX; x++) rc += isSatRed[off + x];
        if (rc >= subMinR) break;
        rby -= 1;
      }
      if (
        rby - rty >= 16 &&
        (subSpanW < bw * 0.86 || rby - rty + 1 < bh * 0.86) &&
        (bestLX > 4 || rty > 4 || bw - 1 - bestRX > 4 || bh - 1 - rby > 4)
      ) {
        const pX = Math.max(2, Math.round(subSpanW * 0.04));
        const pY = Math.max(2, Math.round((rby - rty) * 0.04));
        activeX0 = Math.max(0, bestLX - pX);
        activeX1 = Math.min(bw, bestRX + 1 + pX);
        activeY0 = Math.max(0, rty - pY);
        activeY1 = Math.min(bh, rby + 1 + pY);
      }
    }
  }
  const subW = activeX1 - activeX0;
  const subH = activeY1 - activeY0;
  let coreUsed = core;
  let cropW = bw;
  let cropH = bh;
  if (subW < bw || subH < bh) {
    const trimmed = new Float32Array(subW * subH);
    for (let y = 0; y < subH; y++) {
      const sOff = (activeY0 + y) * bw + activeX0;
      trimmed.set(core.subarray(sOff, sOff + subW), y * subW);
    }
    coreUsed = trimmed;
    cropW = subW;
    cropH = subH;
    tx0 += activeX0;
    ty0 += activeY0;
    tx1 = tx0 + cropW;
    ty1 = ty0 + cropH;
  }
  const finalDigitsCx = tx0 + (cropW - 1) / 2;
  const finalDigitsCy = ty0 + (cropH - 1) / 2;

  // Vertical-envelope row brightness equalization for colored LED signs:
  // rescues dimmer bottom rows under dusk sky or aging LEDs before global thresholding.
  if (box.channel !== 'white_on_dark' && cropH >= 36 && cropW >= 20) {
    const linePeak = new Float32Array(cropH);
    const rowBuf = new Float32Array(cropW);
    for (let y = 0; y < cropH; y++) {
      const off = y * cropW;
      for (let x = 0; x < cropW; x++) rowBuf[x] = coreUsed[off + x];
      rowBuf.sort();
      linePeak[y] = rowBuf[Math.min(cropW - 1, Math.floor(cropW * 0.94))];
    }
    const winR = Math.max(4, Math.floor(cropH / 8));
    const smoothPeak = new Float32Array(cropH);
    for (let y = 0; y < cropH; y++) {
      let mx = 0;
      const ya = Math.max(0, y - winR);
      const yb = Math.min(cropH - 1, y + winR);
      for (let k = ya; k <= yb; k++) {
        if (linePeak[k] > mx) mx = linePeak[k];
      }
      smoothPeak[y] = mx;
    }
    const globalPeak = percentileFloat(smoothPeak, 90);
    if (globalPeak > 80) {
      for (let y = 0; y < cropH; y++) {
        const localP = smoothPeak[y];
        if (localP >= globalPeak * 0.34 && localP < globalPeak * 0.84) {
          const gain = Math.min(2.2, globalPeak / localP);
          const off = y * cropW;
          for (let x = 0; x < cropW; x++) {
            coreUsed[off + x] = Math.min(255, coreUsed[off + x] * gain);
          }
        }
      }
    }
  }

  // Mask out neutral pure-white border/label columns and outer-edge white fragments on colored LED crops
  if (box.channel !== 'white_on_dark') {
    const edgeMargin = Math.max(5, Math.round(cropW * 0.12));
    for (let x = 0; x < cropW; x++) {
      let brightNeutral = 0;
      let colorGlow = 0;
      const inEdge = x < edgeMargin || x >= cropW - edgeMargin;
      for (let y = 0; y < cropH; y++) {
        const idx = (ty0 + y) * srcW * 4 + (tx0 + x) * 4;
        const r = src[idx];
        const g = src[idx + 1];
        const b = src[idx + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const isNeutralWhite = maxC > 160 && maxC - minC < 30;
        if (isNeutralWhite) {
          brightNeutral += 1;
          if (inEdge) coreUsed[y * cropW + x] = 0;
        }
        if (
          (box.channel === 'red' && r - Math.max(g, b) > 50) ||
          (box.channel === 'green' && g - Math.max(r, b) > 42) ||
          (box.channel === 'amber' && Math.min(r, g) - b > 55)
        ) {
          colorGlow += 1;
        }
      }
      if (brightNeutral > cropH * 0.16 && colorGlow < cropH * 0.14) {
        for (let y = 0; y < cropH; y++) {
          coreUsed[y * cropW + x] = 0;
        }
      }
    }
  }

  const isCleanLed = box.channel === 'white_on_dark';
  const stretchToDarkOnWhite = (loPct: number, hiPct: number): GrayImage => {
    const lo = percentileFloat(coreUsed, loPct);
    const hi = Math.max(lo + 1, percentileFloat(coreUsed, hiPct));
    const gray = new Uint8ClampedArray(cropW * cropH);
    for (let i = 0; i < coreUsed.length; i++) {
      const norm = Math.max(0, Math.min(1, (coreUsed[i] - lo) / (hi - lo)));
      gray[i] = Math.round(255 - norm * 255);
    }
    return stripVerticalBorderBars({ data: gray, width: cropW, height: cropH });
  };

  let digitsNormal = isCleanLed ? stretchToDarkOnWhite(72, 95) : stretchToDarkOnWhite(55, 92);
  let digitsAntiBloom = isCleanLed ? stretchToDarkOnWhite(80, 97) : stretchToDarkOnWhite(66, 95);
  let digitsDimBoost = isCleanLed ? stretchToDarkOnWhite(60, 90) : stretchToDarkOnWhite(40, 86);

  const deskewDeg = estimateDeskewAngle(digitsNormal);
  if (deskewDeg !== 0) {
    digitsNormal = stripVerticalBorderBars(rotateGrayImage(digitsNormal, deskewDeg));
    digitsAntiBloom = stripVerticalBorderBars(rotateGrayImage(digitsAntiBloom, deskewDeg));
    digitsDimBoost = stripVerticalBorderBars(rotateGrayImage(digitsDimBoost, deskewDeg));
  }

  // Upscale low-resolution LED crops (e.g. far-away shots or small news screenshots) before
  // row splitting and 7-segment analysis so thin row dividers & 12px digits separate cleanly.
  const upScale = cropH < 110 ? Math.min(2.5, 140 / Math.max(1, cropH)) : 1;
  if (upScale > 1.15) {
    digitsNormal = stripVerticalBorderBars(resizeGrayImage(digitsNormal, upScale));
    digitsAntiBloom = stripVerticalBorderBars(resizeGrayImage(digitsAntiBloom, upScale));
    digitsDimBoost = stripVerticalBorderBars(resizeGrayImage(digitsDimBoost, upScale));
  }

  const rowBands = detectRowBands(digitsNormal);

  // Per-row local contrast normalization rescues dimmer rows under uneven dusk/daylight lighting
  digitsNormal = normalizeRowBandContrast(digitsNormal, rowBands);
  digitsDimBoost = normalizeRowBandContrast(digitsDimBoost, rowBands);

  // Horizontally un-squish oblique side-angle shots (e.g. shot from across the pump island)
  const stretchX = computeForeshorteningStretchX(digitsNormal, rowBands);
  if (stretchX > 1.05) {
    digitsNormal = stretchGrayImageX(digitsNormal, stretchX);
    digitsAntiBloom = stretchGrayImageX(digitsAntiBloom, stretchX);
    digitsDimBoost = stretchGrayImageX(digitsDimBoost, stretchX);
  }
  const digitsSmoothed = smoothGrayImage(digitsNormal);

  // Co-rotate the adjacent left fuel-label strip around the EXACT digits center
  // so tilted pylons never clip top/bottom labels (e.g. 95E / Mpö) or drift vertically!
  const lblW = Math.max(28, Math.round(cropW * 0.65));
  const lx0 = Math.max(0, tx0 - lblW);
  const lx1 = Math.min(srcW, tx0 + 3);
  const lw = Math.max(1, lx1 - lx0);
  const lh = cropH;

  const rad = (deskewDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rawLum = new Float32Array(lw * lh);
  const inBounds = new Uint8Array(lw * lh);

  for (let y = 0; y < lh; y++) {
    const dy = ty0 + y - finalDigitsCy;
    for (let x = 0; x < lw; x++) {
      const dx = lx0 + x - finalDigitsCx;
      const sx = deskewDeg !== 0 ? cos * dx + sin * dy + finalDigitsCx : lx0 + x;
      const sy = deskewDeg !== 0 ? -sin * dx + cos * dy + finalDigitsCy : ty0 + y;
      const ix = Math.round(sx);
      const iy = Math.round(sy);
      const pIdx = y * lw + x;
      if (ix >= 0 && ix < srcW && iy >= 0 && iy < srcH) {
        const off = (iy * srcW + ix) * 4;
        rawLum[pIdx] = 0.299 * src[off] + 0.587 * src[off + 1] + 0.114 * src[off + 2];
        inBounds[pIdx] = 1;
      } else {
        rawLum[pIdx] = -1;
      }
    }
  }

  // Detect panel polarity (dark pylon w/ white text vs bright yellow/white pylon w/ dark text)
  // using the right 38% of the label strip right next to the LED digits.
  const rightStart = Math.floor(lw * 0.62);
  const rightSamples: number[] = [];
  for (let y = 0; y < lh; y++) {
    for (let x = rightStart; x < lw; x++) {
      const p = y * lw + x;
      if (inBounds[p]) rightSamples.push(rawLum[p]);
    }
  }
  rightSamples.sort((a, b) => a - b);
  const panelBgLum = rightSamples.length > 0 ? rightSamples[Math.floor(rightSamples.length * 0.5)] : 70;
  const darkPylonBg = panelBgLum < 130;

  // Trim outside daytime sky / bright background beyond the pylon's left edge
  let pylonLeftX = 0;
  if (darkPylonBg && lw >= 12) {
    let skyRun = 0;
    const skyCutoff = Math.max(145, panelBgLum + 55);
    for (let x = rightStart; x >= 0; x--) {
      const colVals: number[] = [];
      for (let y = 0; y < lh; y++) {
        const p = y * lw + x;
        if (inBounds[p]) colVals.push(rawLum[p]);
      }
      colVals.sort((a, b) => a - b);
      const colMed = colVals.length > 0 ? colVals[Math.floor(colVals.length * 0.5)] : 255;
      if (colMed > skyCutoff) {
        skyRun += 1;
        if (skyRun >= 3) {
          pylonLeftX = Math.min(rightStart, x + skyRun);
          break;
        }
      } else {
        skyRun = 0;
      }
    }
  }

  // Compute label contrast stretch ONLY on inside-pylon columns so outside sky never erodes letters
  const panelVals: number[] = [];
  for (let y = 0; y < lh; y++) {
    for (let x = pylonLeftX; x < lw; x++) {
      const p = y * lw + x;
      if (inBounds[p]) panelVals.push(rawLum[p]);
    }
  }
  const panelArr = Float32Array.from(panelVals);
  const lblGray = new Uint8ClampedArray(lw * lh);
  lblGray.fill(255);

  if (darkPylonBg) {
    const lLo = Math.max(Math.min(panelBgLum + 25, 165), percentileFloat(panelArr, 72));
    const lHi = Math.max(lLo + 18, percentileFloat(panelArr, 95));
    for (let y = 0; y < lh; y++) {
      for (let x = pylonLeftX; x < lw; x++) {
        const p = y * lw + x;
        if (!inBounds[p]) continue;
        const norm = Math.max(0, Math.min(1, (rawLum[p] - lLo) / (lHi - lLo)));
        lblGray[p] = Math.round(255 - norm * 255);
      }
    }
  } else {
    // Bright yellow / white pylon: dark text on bright panel
    const lLo = percentileFloat(panelArr, 8);
    const lHi = Math.max(lLo + 20, percentileFloat(panelArr, 55));
    for (let y = 0; y < lh; y++) {
      for (let x = pylonLeftX; x < lw; x++) {
        const p = y * lw + x;
        if (!inBounds[p]) continue;
        const norm = Math.max(0, Math.min(1, (rawLum[p] - lLo) / (lHi - lLo)));
        lblGray[p] = Math.round(norm * 255);
      }
    }
  }

  const labelsFull = stripVerticalBorderBars({ data: lblGray, width: lw, height: lh });
  const labelHeightRatio = labelsFull.height / Math.max(1, digitsNormal.height);

  // Exact Y-aligned left label slice for each detected digit row band
  const rowLabelSlices: GrayImage[] = rowBands.map((band) => {
    const mappedY0 = Math.round(band.y0 * labelHeightRatio);
    const mappedY1 = Math.round(band.y1 * labelHeightRatio);
    const padY = Math.max(4, Math.round((mappedY1 - mappedY0) * 0.16));
    const sy0 = Math.max(0, mappedY0 - padY);
    const sy1 = Math.min(labelsFull.height, mappedY1 + padY);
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
  y1: number,
  refDigitW: number
): { digit: string; score: number } {
  const gw = x1 - x0;
  const gh = y1 - y0;
  const aspect = gw / Math.max(1, gh);

  const probe = (y0f: number, y1f: number, x0f: number, x1f: number): number => {
    const ya = y0 + Math.round(y0f * gh);
    const yb = Math.max(ya + 1, y0 + Math.round(y1f * gh));
    const xa = x0 + Math.round(x0f * gw);
    const xb = Math.max(xa + 1, x0 + Math.round(x1f * gw));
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

  // Narrow vertical stem -> "1" ONLY when truly narrow relative to peer digits AND not a narrow hollow "0"
  if (aspect < 0.36 && gw < Math.max(8, refDigitW * 0.56)) {
    const midCenter = probe(0.26, 0.74, 0.34, 0.66);
    const midLeft = probe(0.26, 0.74, 0.0, 0.30);
    const midRight = probe(0.26, 0.74, 0.70, 1.0);
    const isHollowZero = midCenter < 0.18 && midLeft > 0.45 && midRight > 0.45 && gw >= 7;
    if (!isHollowZero) {
      return { digit: '1', score: 0.94 };
    }
  }

  // Canonical 7 segments: a(top), b(top-R), c(bot-R), d(bot), e(bot-L), f(top-L), g(mid)
  // Box-mean probes avoid single-pixel corner bleed (keeps "4", "5", "0", superscript "9" crisp),
  // while scaling thin vertical bar probes (b/c/e/f) by 1.35× compensates for narrow 2px LED stems.
  const raw = [
    probe(0.0, 0.17, 0.25, 0.75),
    Math.min(1, probe(0.21, 0.39, 0.68, 1.0) * 1.35),
    Math.min(1, probe(0.59, 0.75, 0.68, 1.0) * 1.35),
    probe(0.83, 1.0, 0.25, 0.75),
    Math.min(1, probe(0.59, 0.75, 0.0, 0.32) * 1.35),
    Math.min(1, probe(0.21, 0.39, 0.0, 0.32) * 1.35),
    probe(0.43, 0.57, 0.25, 0.75),
  ];
  const maxSeg = Math.max(0.32, ...raw);
  const norm = raw.map((v) => Math.min(1, v / maxSeg));

  let bestDigit = '?';
  let bestScore = -1e9;
  for (const tmpl of SEVEN_SEG_TEMPLATES) {
    // Symmetric L1 template agreement: every segment above 0.50 votes ON and below 0.50 votes OFF
    // with exact 1:1 parity (prevents "8" from outscoring "0", "6", or superscript "9").
    let errSum = 0;
    let deadPenalty = 0;
    for (let i = 0; i < 7; i++) {
      errSum += Math.abs(norm[i] - tmpl.bits[i]);
      if (tmpl.bits[i] && norm[i] < 0.22) {
        deadPenalty += (0.25 - norm[i]) * 0.8;
      }
    }
    const score = 1 - errSum / 7 - deadPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestDigit = tmpl.digit;
    }
  }
  if (bestDigit === '7') {
    // A proportional sans-serif "1" has an empty top-left corner above a sloping upper-left nose.
    // That signals a non-7-segment font (e.g. modern LCD/matrix pylons), so abstain and let LSTM read it cleanly.
    const topLeftCorner = probe(0.0, 0.14, 0.0, 0.42);
    const upperLeftFlag = probe(0.20, 0.42, 0.0, 0.42);
    if (topLeftCorner < 0.15 && upperLeftFlag > 0.30 && norm[1] > 0.7 && norm[2] > 0.7) {
      return { digit: '?', score: 0 };
    }
  }
  return { digit: bestDigit, score: bestScore };
}

interface GlyphBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  area: number;
}

/** Extracts 2D connected components inside a horizontal row band, separating decimal dots and merging broken LED segments. */
function segmentRowGlyphs(
  ink: Uint8Array,
  w: number,
  band: RowBand
): { glyphs: GlyphBox[]; dotXs: number[] } {
  const rh = band.y1 - band.y0;
  const visited = new Uint8Array(w * rh);
  const comps: GlyphBox[] = [];

  for (let ly = 0; ly < rh; ly++) {
    const gy = band.y0 + ly;
    for (let x = 0; x < w; x++) {
      const lIdx = ly * w + x;
      if (visited[lIdx] || !ink[gy * w + x]) continue;
      const stack = [lIdx];
      visited[lIdx] = 1;
      let minX = x;
      let maxX = x;
      let minY = gy;
      let maxY = gy;
      let area = 0;

      while (stack.length > 0) {
        const cur = stack.pop()!;
        const cy = Math.floor(cur / w);
        const cx = cur - cy * w;
        const absY = band.y0 + cy;
        area += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (absY < minY) minY = absY;
        if (absY > maxY) maxY = absY;

        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= rh) continue;
          const nAbsY = band.y0 + ny;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= w) continue;
            const nIdx = ny * w + nx;
            if (!visited[nIdx] && ink[nAbsY * w + nx]) {
              visited[nIdx] = 1;
              stack.push(nIdx);
            }
          }
        }
      }
      comps.push({ x0: minX, x1: maxX + 1, y0: minY, y1: maxY + 1, area });
    }
  }

  const dotXs: number[] = [];
  const pieces: GlyphBox[] = [];
  for (const c of comps) {
    const cw = c.x1 - c.x0;
    const ch = c.y1 - c.y0;
    // Standalone decimal point sitting near the baseline of the row
    if (ch <= rh * 0.28 && cw <= rh * 0.28 && c.y0 >= band.y0 + rh * 0.62 && c.area >= 2) {
      dotXs.push((c.x0 + c.x1) / 2);
      continue;
    }
    if (c.area < Math.max(4, Math.floor(rh * 0.14))) continue;
    pieces.push(c);
  }

  // Merge vertically aligned broken LED segments belonging to the same digit,
  // AND merge split 7-segment "4" (upper-left f+g hook + thin bezel gap + narrow right stem b+c).
  pieces.sort((a, b) => a.x0 - b.x0);
  const maxDigitW = rh * 0.80;
  const maxXGap = Math.max(2, Math.floor(rh * 0.07));
  const merged: GlyphBox[] = [];
  for (const p of pieces) {
    let targetIdx = -1;
    for (let i = merged.length - 1; i >= 0; i--) {
      const m = merged[i];
      const mW = m.x1 - m.x0;
      const mH = m.y1 - m.y0;
      const pW = p.x1 - p.x0;
      const pH = p.y1 - p.y0;
      const overlapX = Math.min(m.x1, p.x1) - Math.max(m.x0, p.x0);
      const minW = Math.min(mW, pW);
      const combW = Math.max(m.x1, p.x1) - Math.min(m.x0, p.x0);
      const overlapY = Math.min(m.y1, p.y1) - Math.max(m.y0, p.y0);
      const gapX = p.x0 - m.x1;
      const isSplitFour =
        mH < rh * 0.65 &&
        m.y1 <= band.y0 + rh * 0.72 &&
        pH >= rh * 0.62 &&
        pW <= rh * 0.34 &&
        gapX >= -2 &&
        gapX <= Math.max(3, Math.floor(rh * 0.22));
      const maxSliverH = Math.max(3, Math.floor(rh * 0.14));
      const isDetachedBezelSliver =
        (mH >= rh * 0.72 &&
          pH <= maxSliverH &&
          (p.y0 >= m.y1 || p.y1 <= m.y0) &&
          (p.x1 > m.x1 + 2 || p.x0 < m.x0 - 2)) ||
        (pH >= rh * 0.72 &&
          mH <= maxSliverH &&
          (m.y0 >= p.y1 || m.y1 <= p.y0) &&
          (m.x1 > p.x1 + 2 || m.x0 < p.x0 - 2));
      if (
        !isDetachedBezelSliver &&
        combW <= maxDigitW &&
        (overlapX >= minW * 0.42 ||
          isSplitFour ||
          (gapX <= maxXGap && overlapY < Math.min(mH, pH) * 0.4))
      ) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx >= 0) {
      const m = merged[targetIdx];
      m.x0 = Math.min(m.x0, p.x0);
      m.x1 = Math.max(m.x1, p.x1);
      m.y0 = Math.min(m.y0, p.y0);
      m.y1 = Math.max(m.y1, p.y1);
      m.area += p.area;
    } else {
      merged.push({ ...p });
    }
  }

  // Split rare pairs of bloom-fused adjacent digits along their vertical valley
  const split: GlyphBox[] = [];
  for (const g of merged) {
    const gw = g.x1 - g.x0;
    const gh = g.y1 - g.y0;
    if (gh >= rh * 0.6 && gw > rh * 0.88 && gw <= rh * 1.95) {
      const sStart = g.x0 + Math.floor(gw * 0.30);
      const sEnd = g.x0 + Math.floor(gw * 0.70);
      let bestX = -1;
      let minInk = Infinity;
      for (let x = sStart; x <= sEnd; x++) {
        let col = 0;
        for (let y = g.y0; y < g.y1; y++) col += ink[y * w + x];
        if (col < minInk) {
          minInk = col;
          bestX = x;
        }
      }
      if (bestX > g.x0 + 3 && bestX < g.x1 - 3 && minInk <= Math.max(3, Math.floor(gh * 0.28))) {
        split.push({ x0: g.x0, x1: bestX, y0: g.y0, y1: g.y1, area: g.area >> 1 });
        split.push({ x0: bestX + 1, x1: g.x1, y0: g.y0, y1: g.y1, area: g.area >> 1 });
        continue;
      }
    }
    split.push(g);
  }

  // Trim bloom-fused decimal dots symmetrically:
  // - bottom-RIGHT dot fused onto digit 1 (e.g. "1." or "2." in heavy night bloom)
  // - bottom-LEFT dot fused onto digit 2 (e.g. ".8" or ".9" on compact Finnish LED signs)
  for (let i = 0; i < Math.min(2, split.length); i++) {
    const g = split[i];
    const gh = g.y1 - g.y0;
    if (gh < rh * 0.6) continue;
    const upperCut = g.y0 + Math.floor(gh * 0.66);
    let upperMinX = g.x1;
    let upperMaxX = g.x0;
    for (let y = g.y0; y < upperCut; y++) {
      const off = y * w;
      for (let x = g.x0; x < g.x1; x++) {
        if (ink[off + x]) {
          if (x < upperMinX) upperMinX = x;
          if (x > upperMaxX) upperMaxX = x;
        }
      }
    }
    if (i === 0 && g.x1 - (upperMaxX + 1) >= 2 && upperMaxX - g.x0 >= 2) {
      dotXs.push((upperMaxX + 1 + g.x1) / 2);
      g.x1 = upperMaxX + 1;
    }
    if (i === 1 && upperMinX - g.x0 >= 2 && g.x1 - upperMinX >= 4) {
      dotXs.push((g.x0 + upperMinX) / 2);
      g.x0 = upperMinX;
    }
  }

  split.sort((a, b) => a.x0 - b.x0);
  return { glyphs: split, dotXs };
}

/**
 * Pure-JS connected-component 7-segment LED row reader (<2ms, zero downloads) with per-row
 * adaptive binarization, superscript 1/10th-cent digit support, and foreign XX.XX decimal detection.
 */
export function readSevenSegmentPriceSlotsDetailed(
  img: GrayImage,
  darkThreshold = 95,
  minPrice = 0.8,
  maxPrice = 3.49
): SevenSegmentReadResult {
  // On large close-up dot-matrix crops (>210px tall), a single 3×3 smooth bridges discrete LED dot
  // gaps inside a "9" or "8" without softening standard medium-height 7-segment bars.
  const srcImg = img.height > 210 ? smoothGrayImage(img) : img;
  const { data, width: w, height: h } = srcImg;
  if (w < 24 || h < 18) return { slots: [], confidences: [], foreignDecimalRows: 0 };

  const bands = detectRowBands(srcImg, Math.max(145, darkThreshold + 30));
  if (bands.length === 0) return { slots: [], confidences: [], foreignDecimalRows: 0 };

  const slots: Array<number | null> = [];
  const confidences: number[] = [];
  let foreignDecimalRows = 0;

  for (const band of bands) {
    const rh = band.y1 - band.y0;
    // Per-row adaptive threshold between darkest ink and white background
    let minV = 255;
    let maxV = 0;
    for (let y = band.y0; y < band.y1; y++) {
      const off = y * w;
      for (let x = 0; x < w; x++) {
        const v = data[off + x];
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }
    const baseThr = Math.min(185, Math.max(darkThreshold, Math.round(minV + (maxV - minV) * 0.52)));
    // If a faint gray bezel line bridged adjacent digits at baseThr, retry the row at a firmer cutoff
    const tryThresholds = baseThr > 105 ? [baseThr, Math.max(72, baseThr - 34)] : [baseThr];

    let rowSlot: number | null = null;
    let rowConf = 0;
    let rowForeign = false;

    for (const rowThr of tryThresholds) {
      const ink = new Uint8Array(w * h);
      for (let y = band.y0; y < band.y1; y++) {
        const off = y * w;
        for (let x = 0; x < w; x++) {
          ink[off + x] = data[off + x] < rowThr ? 1 : 0;
        }
      }

      const { glyphs, dotXs } = segmentRowGlyphs(ink, w, band);

      // Keep full-height digits + optional raised superscript 4th digit (1/10th-cent on SEO/Teboil)
      // Skip ultra-thin low-ink noise hairlines (e.g. 2px bezel reflections between digits)
      const filtered: GlyphBox[] = [];
      for (let i = 0; i < glyphs.length; i++) {
        const g = glyphs[i];
        const gh = g.y1 - g.y0;
        const gw = g.x1 - g.x0;
        if (gw < 2 || gw > rh * 0.92) continue;
        if (gw <= 2 && g.area / Math.max(1, gw * gh) < 0.35) continue;
        if (gh >= rh * 0.60) {
          filtered.push(g);
        } else if (
          filtered.length === 3 &&
          i === glyphs.length - 1 &&
          gh >= rh * 0.40 &&
          g.y0 <= band.y0 + rh * 0.30
        ) {
          filtered.push(g);
        }
      }

      // Drop a stray thin left- or right-edge bezel bar if it produced a 5th narrow glyph
      if (
        filtered.length === 5 &&
        filtered[0].x0 <= Math.max(4, w * 0.06) &&
        filtered[0].x1 - filtered[0].x0 < rh * 0.22
      ) {
        filtered.shift();
      }
      if (filtered.length === 5 && filtered[4].x1 - filtered[4].x0 < rh * 0.22) {
        filtered.pop();
      }

      // If only 3 tall glyphs were found, one may be a bloom-fused pair (e.g. narrow "1" + "." + "9" = ~0.75*rh);
      // split the widest blob along its clearest internal vertical valley to recover all 4 digits.
      if (filtered.length === 3) {
        let widestIdx = -1;
        let widestW = 0;
        for (let i = 0; i < 3; i++) {
          const gw = filtered[i].x1 - filtered[i].x0;
          if (gw > widestW) {
            widestW = gw;
            widestIdx = i;
          }
        }
        if (widestIdx >= 0 && widestW >= rh * 0.64) {
          const g = filtered[widestIdx];
          const gh = g.y1 - g.y0;
          const sStart = g.x0 + Math.max(3, Math.floor(widestW * 0.18));
          const sEnd = g.x0 + Math.min(widestW - 4, Math.floor(widestW * 0.76));
          let bestX = -1;
          let minInk = Infinity;
          for (let x = sStart; x <= sEnd; x++) {
            let col = 0;
            for (let y = g.y0; y < g.y1; y++) col += ink[y * w + x];
            if (col < minInk) {
              minInk = col;
              bestX = x;
            }
          }
          if (bestX > g.x0 + 2 && bestX < g.x1 - 2 && minInk <= Math.max(4, Math.floor(gh * 0.30))) {
            const leftBox: GlyphBox = { x0: g.x0, x1: bestX, y0: g.y0, y1: g.y1, area: g.area >> 1 };
            const rightBox: GlyphBox = { x0: bestX + 1, x1: g.x1, y0: g.y0, y1: g.y1, area: g.area >> 1 };
            const uCut = g.y0 + Math.floor(gh * 0.66);
            let lMax = leftBox.x0;
            for (let y = leftBox.y0; y < uCut; y++) {
              for (let x = leftBox.x0; x < leftBox.x1; x++) if (ink[y * w + x] && x > lMax) lMax = x;
            }
            if (leftBox.x1 - (lMax + 1) >= 2 && lMax - leftBox.x0 >= 2) leftBox.x1 = lMax + 1;
            let rMin = rightBox.x1;
            for (let y = rightBox.y0; y < uCut; y++) {
              for (let x = rightBox.x0; x < rightBox.x1; x++) if (ink[y * w + x] && x < rMin) rMin = x;
            }
            if (rMin - rightBox.x0 >= 2 && rightBox.x1 - rMin >= 4) rightBox.x0 = rMin;
            if (widestIdx === 0) dotXs.push(bestX);
            filtered.splice(widestIdx, 1, leftBox, rightBox);
          }
        }
      }

      // Re-attach detached baseline segments sitting directly inside a full-height digit's own X-column
      if (filtered.length === 4) {
        for (let i = 0; i < 4; i++) {
          const g = filtered[i];
          const gh = g.y1 - g.y0;
          if (i === 3 && gh < rh * 0.60) continue;
          if (band.y1 - g.y1 >= 3 && band.y1 - g.y1 <= rh * 0.34) {
            let belowInk = 0;
            let maxY = g.y1;
            for (let y = g.y1; y < band.y1; y++) {
              for (let x = g.x0; x < g.x1; x++) {
                if (ink[y * w + x]) {
                  belowInk += 1;
                  if (y + 1 > maxY) maxY = y + 1;
                }
              }
            }
            if (belowInk >= Math.max(4, Math.floor((g.x1 - g.x0) * 0.45))) {
              g.y1 = maxY;
            }
          }
        }
      }

      if (filtered.length === 4) {
        const hasFirstDot = dotXs.some((dx) => dx >= filtered[0].x1 - 3 && dx <= filtered[1].x0 + 3);
        const hasMiddleDot = dotXs.some((dx) => dx >= filtered[1].x1 - 3 && dx <= filtered[2].x0 + 3);
        const hasThirdDot = dotXs.some((dx) => dx >= filtered[2].x1 - 3 && dx <= filtered[3].x0 + 3);
        if (hasMiddleDot && !hasFirstDot && !hasThirdDot) {
          rowForeign = true;
          break;
        }

        const refDigitW = Math.max(...filtered.map((g) => g.x1 - g.x0));
        const classified = filtered.map((g) =>
          classifySevenSegmentGlyph(ink, w, g.x0, g.x1, g.y0, g.y1, refDigitW)
        );
        const avgScore = classified.reduce((acc, d) => acc + d.score, 0) / 4;
        const minScore = Math.min(...classified.map((d) => d.score));
        const str = classified.map((d) => d.digit).join('');
        const val = Number.parseInt(str, 10) / 1000;
        if (
          str !== '1111' &&
          str !== '1000' &&
          avgScore >= 0.72 &&
          minScore >= 0.58 &&
          val >= minPrice &&
          val <= maxPrice
        ) {
          rowSlot = Number(val.toFixed(3));
          rowConf = Number(avgScore.toFixed(3));
          break;
        }
        // If 4 clean glyphs were already found and out-of-range (e.g. "3.888" or "0000"), do not lower threshold
        if (avgScore >= 0.72 && minScore >= 0.58) break;
      }
    }

    if (rowForeign) foreignDecimalRows += 1;
    slots.push(rowSlot);
    confidences.push(rowConf);
  }

  return { slots, confidences, foreignDecimalRows };
}

/** Backwards-compatible convenience wrapper returning slot values directly. */
export function readSevenSegmentPriceSlots(
  img: GrayImage,
  darkThreshold = 95,
  minPrice = 0.8,
  maxPrice = 3.49
): Array<number | null> {
  return readSevenSegmentPriceSlotsDetailed(img, darkThreshold, minPrice, maxPrice).slots;
}
