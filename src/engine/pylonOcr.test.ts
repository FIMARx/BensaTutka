import { describe, expect, it } from 'vitest';
import { extractPricesFromLine, parseFinnishPylonText } from './pylonOcr';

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
    const labelled = parseFinnishPylonText('95E10 1.349\n98E5 2.189\nDIESEL 2.990', 80);
    expect(labelled.prices).toEqual({ '98E5': 2.189 });
  });

  it('knows an unlabelled price below every petrol price as RE85', () => {
    const cropped = parseFinnishPylonText('2.049\n1.389', 80);
    expect(cropped.prices).toEqual({ '95E10': 2.049, RE85: 1.389 });
  });

  it('ignores non-price numbers like octane labels and years', () => {
    expect(extractPricesFromLine('95E10 2026')).toEqual([]);
    expect(extractPricesFromLine('98E5 1.829')).toEqual([1.829]);
  });
});
