import { describe, expect, it } from 'vitest';
import { TEST_COLORS, isFaithful } from './canvasTrust';

/** The pixels that a canvas gives back: the left half in one colour, the right half in another. */
const readBack = (change: (value: number, index: number) => number) => {
  const pixels: number[] = [];
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 8; x++) pixels.push(...TEST_COLORS[x < 4 ? 0 : 1], 255);
  }
  return Uint8ClampedArray.from(pixels, change);
};

describe('reading a canvas', () => {
  it('trusts exact and slightly rounded colours', () => {
    expect(isFaithful(readBack((v) => v), 8)).toBe(true);
    expect(isFaithful(readBack((v, i) => v + (i % 3) - 1), 8)).toBe(true);
  });

  it('does not trust what a browser returns to stop fingerprinting', () => {
    expect(isFaithful(readBack((_, i) => (i * 97) % 256), 8)).toBe(false); // random data
    expect(isFaithful(readBack(() => 255), 8)).toBe(false); // all white
    expect(isFaithful(readBack((v, i) => (i % 64 < 8 ? 255 - v : v)), 8)).toBe(false); // partly changed
  });
});
