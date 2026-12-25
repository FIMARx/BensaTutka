import { expect, it } from 'vitest';
import { layoutOf } from './layout';

it.each([
  [320, 568, 'phone'],
  [414, 896, 'phone'],
  [600, 900, 'phone'],
  [360, 300, 'phone'], // upright with the keyboard open
  [740, 360, 'sideways'],
  [844, 390, 'sideways'],
  [768, 1024, 'wide'],
  [1280, 720, 'wide'],
])('%i x %i is %s', (width, height, layout) => expect(layoutOf(width, height)).toBe(layout));
