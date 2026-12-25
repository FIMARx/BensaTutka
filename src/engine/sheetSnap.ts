export type SheetStop = 'low' | 'half' | 'full';

const STOPS: SheetStop[] = ['low', 'half', 'full'];
/** The top edge and the first line of the list */
const LOW_PX = 116;
/** From this speed on (px per ms) a flick counts, not the place where the finger lets go. */
const FLICK_SPEED = 0.4;

/** @param frame height above the bottom bar  @param top what search and fuels take of it */
export function sheetHeights(frame: number, top: number): Record<SheetStop, number> {
  const low = Math.min(LOW_PX, frame);
  const half = Math.max(low, Math.round(frame / 2));
  return { low, half, full: Math.max(half, frame - top) };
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
