export type SheetStop = 'low' | 'half' | 'full';

const STOPS: SheetStop[] = ['low', 'half', 'full'];
/** The top edge and the first line of the list */
const LOW_PX = 116;
/** On short phones half the height would leave only a strip of the list or of the station page. */
const HALF_MIN_PX = 300;
const HALF_MIN_LARGE_TEXT_PX = 340;
/** From this speed on (px per ms) a flick counts, not the place where the finger lets go. */
const FLICK_SPEED = 0.4;

/** @param frame height above the bottom bar  @param top what search and fuels take of it */
export function sheetHeights(
  frame: number,
  top: number,
  largeText = false
): Record<SheetStop, number> {
  const low = Math.min(LOW_PX, frame);
  const least = largeText ? HALF_MIN_LARGE_TEXT_PX : HALF_MIN_PX;
  const full = Math.max(low, frame - top);
  const half = Math.min(full, Math.max(low, least, Math.round(frame / 2)));
  return { low, half, full };
}

/** Where the sheet comes to rest. `velocity` in px per ms, up is positive. */
export function nextStop(
  heights: Record<SheetStop, number>,
  height: number,
  velocity: number
): SheetStop {
  if (velocity >= FLICK_SPEED) return STOPS.find((s) => heights[s] > height) ?? 'full';
  if (velocity <= -FLICK_SPEED) {
    return [...STOPS].reverse().find((s) => heights[s] < height) ?? 'low';
  }
  const gap = (s: SheetStop) => Math.abs(heights[s] - height);
  return STOPS.reduce((nearest, s) => (gap(s) < gap(nearest) ? s : nearest));
}
