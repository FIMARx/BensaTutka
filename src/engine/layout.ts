/** 'phone': upright. 'sideways': a phone on its side. 'wide': tablets and computers. */
export type Layout = 'phone' | 'sideways' | 'wide';

/** The same limits as the variants `sideways` and `wide` in index.css. */
export function layoutOf(width: number, height: number): Layout {
  if (height <= 500 && width >= 560) return 'sideways';
  return width >= 768 ? 'wide' : 'phone';
}
