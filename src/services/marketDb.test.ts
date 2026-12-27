import { describe, expect, it } from 'vitest';
import { convertSekToEurPerLiter } from './marketDb';

describe('marketDb SEK to EUR converter for Haaparanta stations', () => {
  it('converts Swedish krona pump prices to 3-decimal EUR/L', () => {
    expect(convertSekToEurPerLiter(17.49, 11.24)).toBe(1.556);
    expect(convertSekToEurPerLiter(18.99, 11.35)).toBe(1.673);
    expect(convertSekToEurPerLiter(0, 11.24)).toBe(0);
    expect(convertSekToEurPerLiter(-5, 11.24)).toBe(0);
  });
});
