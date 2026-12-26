import { describe, expect, it } from 'vitest';
import { detectBrowserLanguage, getPriceFreshness } from './translations';

describe('detectBrowserLanguage', () => {
  it('picks Finnish when fi or fi-FI is preferred first', () => {
    expect(detectBrowserLanguage(['fi-FI', 'en-US'])).toBe('fi');
    expect(detectBrowserLanguage(['fi'])).toBe('fi');
    expect(detectBrowserLanguage(['sv-FI', 'fi-FI', 'en-US'])).toBe('fi');
  });

  it('picks English when en is preferred first or no Finnish match exists', () => {
    expect(detectBrowserLanguage(['en-US', 'fi-FI'])).toBe('en');
    expect(detectBrowserLanguage(['en-GB'])).toBe('en');
    expect(detectBrowserLanguage(['de-DE', 'sv-SE'])).toBe('en');
  });
});

describe('getPriceFreshness', () => {
  it('classifies fresh, aging, and stale price timestamps in EN and FI', () => {
    const freshIso = new Date(Date.now() - 25 * 60_000).toISOString();
    const agingIso = new Date(Date.now() - 5 * 3_600_000).toISOString();
    const staleIso = new Date(Date.now() - 18 * 3_600_000).toISOString();

    expect(getPriceFreshness(freshIso, 'en').tier).toBe('fresh');
    expect(getPriceFreshness(agingIso, 'en').tier).toBe('aging');
    const staleEn = getPriceFreshness(staleIso, 'en');
    expect(staleEn.tier).toBe('stale');
    expect(staleEn.staleNote).toContain('outdated');

    const staleFi = getPriceFreshness(staleIso, 'fi');
    expect(staleFi.tier).toBe('stale');
    expect(staleFi.updatedLabel).toContain('Tarkistettu');
    expect(staleFi.staleNote).toContain('vanhentunut');
    expect(staleEn.updatedLabel).toContain('Checked');
  });
});
