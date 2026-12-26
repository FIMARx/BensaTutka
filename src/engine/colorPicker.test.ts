import { describe, expect, it } from 'vitest';
import { hexToHsv, hsvToHex, isValidHex6 } from './colorPicker';

describe('HSV color picker math', () => {
  it('validates 6-digit hex strings', () => {
    expect(isValidHex6('#FF6B1A')).toBe(true);
    expect(isValidHex6('#10b981')).toBe(true);
    expect(isValidHex6('#fff')).toBe(false);
    expect(isValidHex6('not-a-hex')).toBe(false);
  });

  it('round-trips brand and theme accent colors accurately', () => {
    for (const hex of ['#FF6B1A', '#EC4899', '#3B82F6', '#10B981', '#A855F7', '#000000', '#FFFFFF']) {
      const hsv = hexToHsv(hex);
      expect(hsvToHex(hsv)).toBe(hex);
    }
  });

  it('clamps out-of-range HSV values cleanly', () => {
    expect(hsvToHex({ h: 720, s: 2, v: 2 })).toBe('#FF0000');
    expect(hsvToHex({ h: -120, s: 1, v: 1 })).toBe('#0000FF');
  });
});
