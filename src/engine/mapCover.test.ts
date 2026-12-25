import { expect, it } from 'vitest';
import { NOT_COVERED, isCovered, visibleMiddle } from './mapCover';

it('finds the middle of the part of the map that can be seen', () => {
  expect(visibleMiddle({ top: 0, right: 380, bottom: 0, left: 0 })).toEqual({ x: -190, y: 0 });
  expect(visibleMiddle({ top: 112, right: 0, bottom: 340, left: 0 })).toEqual({ x: 0, y: -114 });
  expect(isCovered(NOT_COVERED)).toBe(false);
  expect(isCovered({ ...NOT_COVERED, top: 1 })).toBe(true);
});
