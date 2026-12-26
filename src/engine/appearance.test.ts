import { describe, expect, it } from 'vitest';
import {
  ACCENT_HEX,
  DEFAULT_APPEARANCE,
  computeAccessibleAccent,
  contrastRatio,
  resolveAppearanceTokens,
  sanitizeFontName,
  sanitizeHex,
} from './appearance';

describe('appearance customization engine', () => {
  it('leaves CSS defaults untouched when using DEFAULT_APPEARANCE', () => {
    expect(resolveAppearanceTokens(DEFAULT_APPEARANCE, 'dark')).toEqual({});
    expect(resolveAppearanceTokens(DEFAULT_APPEARANCE, 'light')).toEqual({});
  });

  it('guarantees WCAG >= 4.5:1 text contrast for every preset and extreme custom colors', () => {
    const colors = [...Object.values(ACCENT_HEX), '#FFFF00', '#111111', '#FFB6C1', '#00FFCC'];
    for (const hex of colors) {
      const dark = computeAccessibleAccent(hex, 'dark', '#111316');
      const light = computeAccessibleAccent(hex, 'light', '#FFFFFF');
      expect(contrastRatio(dark.text, '#111316')).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(light.text, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(dark.primary, dark.onAccent)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(light.primary, light.onAccent)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('sanitizes custom hex and font names safely against injection', () => {
    expect(sanitizeHex('ec4899')).toBe('#EC4899');
    expect(sanitizeHex('bad-color')).toBe('#FF6B1A');
    expect(sanitizeFontName('JetBrains Mono; } body { display:none')).toBe(
      'JetBrains Mono body displaynone'
    );
  });

  it('emits surface, accent, font, and corner tokens cleanly', () => {
    const tokens = resolveAppearanceTokens(
      {
        accent: 'pink',
        customHex: '#EC4899',
        surface: 'sakura',
        font: 'mono',
        customFont: '',
        corners: 'pill',
      },
      'dark'
    );
    expect(tokens['--bg-canvas']).toBe('#140B12');
    expect(tokens['--accent-primary']).toBeTruthy();
    expect(tokens['--font-sans']).toContain('monospace');
    expect(tokens['--radius-lg']).toBe('9999px');
  });
});
