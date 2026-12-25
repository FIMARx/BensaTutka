const TILE_PX = 512;
/** The size of a pin with a little air around it */
const WIDTH_PX = 92;
const WIDTH_WITH_AGE_PX = 130;
const HEIGHT_PX = 40;

/** How far apart two pins have to be, in degrees. `zoom` counts like in MapLibre (512 px tiles). */
export function pinSpacing(zoom: number, lat: number, withAge: boolean): { lat: number; lng: number } {
  const degreesPerPixel = 360 / (TILE_PX * 2 ** zoom);
  return {
    lat: HEIGHT_PX * degreesPerPixel * Math.cos((lat * Math.PI) / 180),
    lng: (withAge ? WIDTH_WITH_AGE_PX : WIDTH_PX) * degreesPerPixel,
  };
}
