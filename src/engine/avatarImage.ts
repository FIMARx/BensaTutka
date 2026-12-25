import { canReadCanvas } from './canvasTrust';

export class CanvasBlockedError extends Error {}

/**
 * A square JPEG of 5–8 kB. The original file must never be uploaded instead:
 * a photo's metadata can hold the place where it was taken.
 */
export async function makeAvatarImage(file: File, size = 160): Promise<Blob> {
  if (!canReadCanvas()) throw new CanvasBlockedError();

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    // JPEG has no transparency: without this a transparent logo gets a black background
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);

    const side = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size
    );

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the image'))),
        'image/jpeg',
        0.84
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
