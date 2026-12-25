export const TEST_COLORS = [
  [200, 40, 90],
  [20, 160, 230],
] as const;

/** Whether pixels are still the two coloured halves that were drawn. Small rounding is fine. */
export function isFaithful(pixels: Uint8ClampedArray, width: number): boolean {
  for (let i = 0; i < pixels.length; i += 4) {
    const drawn = TEST_COLORS[(i / 4) % width < width / 2 ? 0 : 1];
    if (drawn.some((value, channel) => Math.abs(pixels[i + channel] - value) > 8)) return false;
  }
  return true;
}

/**
 * Browsers that resist fingerprinting (LibreWolf, Tor Browser) give a page random pixels
 * instead of the picture on its canvas, unless the user allows canvas data for the site.
 */
export function canReadCanvas(): boolean {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  TEST_COLORS.forEach((color, half) => {
    ctx.fillStyle = `rgb(${color.join(' ')})`;
    ctx.fillRect((half * size) / 2, 0, size / 2, size);
  });
  return isFaithful(ctx.getImageData(0, 0, size, size).data, size);
}
