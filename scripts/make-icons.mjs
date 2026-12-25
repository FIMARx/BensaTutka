// Draws the PNG icons for the home screen from public/icon.svg. The results are kept in the project,
// so this only has to run again when the icon changes: node scripts/make-icons.mjs
// `sharp` comes with wrangler.
import { mkdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';

const round = readFileSync('public/icon.svg', 'utf8');
// Phones cut these into their own shape, so the background has to reach the corners. The drawing
// itself already stays inside the circle that is never cut off.
const square = round.replace(' rx="28"', '');
if (square === round) throw new Error('The background of icon.svg looks different than expected.');

const ICONS = [
  ['icon-180.png', 180, square],
  ['icon-192.png', 192, round],
  ['icon-512.png', 512, round],
  ['maskable-512.png', 512, square],
];

mkdirSync('public/icons', { recursive: true });
for (const [name, size, drawing] of ICONS) {
  const picture = sharp(Buffer.from(drawing), { density: (72 * size) / 128 }).resize(size, size);
  await picture.png({ compressionLevel: 9 }).toFile(`public/icons/${name}`);
}
