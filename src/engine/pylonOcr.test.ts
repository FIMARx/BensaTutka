import { describe, expect, it } from 'vitest';
import {
  extractLedDigitSlots,
  extractPricesFromLine,
  hasForeignTwoDigitCurrency,
  mergeMultiPassDigitSlots,
  parseFinnishPylonText,
  parseLedCropOutput,
} from './pylonOcr';

describe('Finnish Pylon OCR Parser', () => {
  it('parses standard Finnish multi-grade pylon text with dot and comma decimals', () => {
    const raw = `
      NESTE EXPRESS
      95E10   1,749
      98E5    1,839
      DIESEL  1.719
      RE85    1,359
    `;
    const res = parseFinnishPylonText(raw, 94);
    expect(res.detectedBrand).toBe('Neste Express');
    expect(res.prices['95E10']).toBe(1.749);
    expect(res.prices['98E5']).toBe(1.839);
    expect(res.prices.diesel).toBe(1.719);
    expect(res.prices.RE85).toBe(1.359);
  });

  it('handles noisy LED OCR output (missing decimals, l/I/O confusions, split lines)', () => {
    const raw = `
      ST1
      95 E10
      l.759
      98 E5
      1849
      DIESEL
      1,7O9
      EKO E85 1349
    `;
    const res = parseFinnishPylonText(raw, 86, 'led_inverted');
    expect(res.detectedBrand).toBe('St1');
    expect(res.prices['95E10']).toBe(1.759);
    expect(res.prices['98E5']).toBe(1.849);
    expect(res.prices.diesel).toBe(1.709);
    expect(res.prices.RE85).toBe(1.349);
  });

  it('handles real Tesseract label confusions like 98ES5, 95E1O, and RE8S', () => {
    const raw = `
      95E1O 1.732
      98ES5 1.950
      D1ESEL 1.708
      RE8S 1.364
    `;
    const res = parseFinnishPylonText(raw, 78);
    expect(res.prices['95E10']).toBe(1.732);
    expect(res.prices['98E5']).toBe(1.95);
    expect(res.prices.diesel).toBe(1.708);
    expect(res.prices.RE85).toBe(1.364);
  });

  it('handles tightly cropped unlabeled 3-row pylons in Finnish top-to-bottom order', () => {
    const raw = `
      1.739
      1.829
      1.699
    `;
    const res = parseFinnishPylonText(raw, 88);
    expect(res.prices['95E10']).toBe(1.739);
    expect(res.prices['98E5']).toBe(1.829);
    expect(res.prices.diesel).toBe(1.699);
  });

  it('drops a misread price that no pump shows, which would cost the driver a warning', () => {
    const labelled = parseFinnishPylonText('95E10 1.349\n98E5 2.189\nDIESEL 3.990', 80);
    expect(labelled.prices).toEqual({ '98E5': 2.189 });
  });

  it('accepts legitimate Finnish high-price spikes up to 3.49 €/L while rejecting 3.888 glitches', () => {
    const spike = parseFinnishPylonText('95E 2.999\n98E 2.959\nDI 2.584', 86);
    expect(spike.prices).toEqual({ '95E10': 2.999, '98E5': 2.959, diesel: 2.584 });

    const glitch = parseFinnishPylonText('95E 3.888\n98E 1.674\nDI 3.888', 86);
    expect(glitch.prices).toEqual({ '98E5': 1.674 });
  });

  it('rejects foreign two-digit currency signs such as Swedish SEK prices', () => {
    const sek = 'E85 14.99\n95 14.69\nD 16.34';
    expect(hasForeignTwoDigitCurrency(sek)).toBe(true);
    expect(parseFinnishPylonText(sek, 90).prices).toEqual({});
  });

  it('maps Mpö/Mpc OCR labels to LPO and keeps explicit Y-aligned rows anchored', () => {
    const res = parseLedCropOutput(
      '',
      '95E\n98E\nMpc',
      85,
      ['95E', 'j 98E', 'o', 'Mpc'],
      [2.538, 1.618, 2.438, 1.998]
    );
    expect(res.prices).toEqual({
      '95E10': 2.538,
      '98E5': 1.618,
      diesel: 2.438,
      LPO: 1.998,
    });
  });

  it('rejects unsupported single-pass >=3.00 € glitch votes in multi-pass consensus', () => {
    const consensus = mergeMultiPassDigitSlots(
      [
        [3.388, 1.674, null],
        [null, 1.674, null],
        [null, 1.674, null],
      ],
      3
    );
    expect(consensus).toEqual([null, 1.674, null]);
  });

  it('knows an unlabelled price below every petrol price as RE85', () => {
    const cropped = parseFinnishPylonText('2.049\n1.389', 80);
    expect(cropped.prices).toEqual({ '95E10': 2.049, RE85: 1.389 });
  });

  it('ignores non-price numbers like octane labels and years', () => {
    expect(extractPricesFromLine('95E10 2026')).toEqual([]);
    expect(extractPricesFromLine('98E5 1.829')).toEqual([1.829]);
  });

  it('pairs auto-cropped 7-segment LED digits with left-column Finnish labels', () => {
    const res = parseLedCropOutput(
      '2044\n2144\n2374',
      'Futura\n95\nFutura\n98\nFutura\nD',
      78
    );
    expect(res.passUsed).toBe('led_crop');
    expect(res.prices).toEqual({
      '95E10': 2.044,
      '98E5': 2.144,
      diesel: 2.374,
    });
  });

  it('reads 2.026 €/L from an LED digit crop without confusing it with a calendar year', () => {
    const res = parseLedCropOutput('2026\n2126\n2249', '', 70);
    expect(res.prices).toEqual({
      '95E10': 2.026,
      '98E5': 2.126,
      diesel: 2.249,
    });
  });

  it('ignores car wash time ranges and percentage promos like "klo 21-06" and "-50%"', () => {
    expect(extractPricesFromLine('Yöpesut klo 21-06 -50%', undefined, true)).toEqual([]);
    expect(extractPricesFromLine('21-06', undefined, true)).toEqual([]);
  });

  it('merges multi-pass LED slots without shifting rows when one pass drops a row', () => {
    const p1 = extractLedDigitSlots('204,\n2.144\n2374'); // [null, 2.144, 2.374]
    const p2 = extractLedDigitSlots('2044\n2.14\n23'); // [2.044, 2.140, null]
    const p3 = [2.044, 2.144, 2.374]; // 7-segment voter
    const consensus = mergeMultiPassDigitSlots([p1, p2, p3], 3);
    expect(consensus).toEqual([2.044, 2.144, 2.374]);

    // If Row 0 stays unreadable (null), Row 1 & Row 2 stay locked to 98E5 & diesel (never shifted to 95E10!)
    const partial = parseLedCropOutput('', '', 80, ['Futura 95', 'Futura 98', 'Futura D'], [null, 2.144, 2.374]);
    expect(partial.prices).toEqual({ '98E5': 2.144, diesel: 2.374 });
  });
});
