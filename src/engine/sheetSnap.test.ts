import { describe, expect, it } from 'vitest';
import { nextStop, sheetHeights } from './sheetSnap';

describe('sheetSnap', () => {
  const heights = sheetHeights(682, 112); // a 360 x 740 phone

  it('has three heights', () => expect(heights).toEqual({ low: 116, half: 341, full: 570 }));

  it('never puts a higher stop below a lower one', () =>
    expect(sheetHeights(200, 112)).toEqual({ low: 116, half: 116, full: 116 }));

  it('shows enough of the list on a short phone', () =>
    expect(sheetHeights(509, 116)).toEqual({ low: 116, half: 300, full: 393 }));

  it('shows more of it with large text', () =>
    expect(sheetHeights(502, 130, true).half).toBe(340));

  it('goes to the nearest stop when let go slowly', () => {
    expect(nextStop(heights, 300, 0)).toBe('half');
    expect(nextStop(heights, 200, 0.1)).toBe('low');
  });

  it('follows a quick flick', () => {
    expect(nextStop(heights, 130, 0.6)).toBe('half');
    expect(nextStop(heights, 345, 0.6)).toBe('full');
    expect(nextStop(heights, 560, -0.6)).toBe('half');
    expect(nextStop(heights, 116, -0.6)).toBe('low');
  });
});
