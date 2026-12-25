/** How much of the map lies under other things, in px from each side. */
export interface MapCover {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NOT_COVERED: MapCover = { top: 0, right: 0, bottom: 0, left: 0 };

export const isCovered = (cover: MapCover) =>
  cover.top + cover.right + cover.bottom + cover.left > 0;

/** From the middle of the map to the middle of its visible part. */
export const visibleMiddle = (cover: MapCover) => ({
  x: (cover.left - cover.right) / 2,
  y: (cover.top - cover.bottom) / 2,
});

/** The cover for the style sheet, which keeps the map's own buttons and the source line clear of it. */
export const coverStyle = (cover: MapCover) =>
  ({
    '--map-top': `${cover.top}px`,
    '--map-right': `${cover.right}px`,
    '--map-bottom': `${cover.bottom}px`,
  }) as Record<string, string>;
