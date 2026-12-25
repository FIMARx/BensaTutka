import { describe, expect, it } from 'vitest';
import { pinSpacing } from './pinSpacing';

/** Degrees back to pixels on a map with 512 px tiles */
const pixels = (zoom: number, lat: number) => {
  const { lat: dLat, lng: dLng } = pinSpacing(zoom, lat, false);
  const perLng = (512 * 2 ** zoom) / 360;
  return { x: dLng * perLng, y: (dLat * perLng) / Math.cos((lat * Math.PI) / 180) };
};

describe('pinSpacing', () => {
  it('keeps the same distance on the screen at every zoom and latitude', () => {
    for (const [zoom, lat] of [[10, 60], [11.4, 60.17], [14, 69]]) {
      expect(pixels(zoom, lat).x).toBeCloseTo(92, 3);
      expect(pixels(zoom, lat).y).toBeCloseTo(40, 3);
    }
  });

  it('leaves more room beside a pin that also shows its age', () =>
    expect(pinSpacing(13, 60, true).lng / pinSpacing(13, 60, false).lng).toBeCloseTo(130 / 92, 5));
});
