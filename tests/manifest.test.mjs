import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readAddress } from '../src/engine/appAddress';

const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
const page = readFileSync('index.html', 'utf8');

/** Width and height as they are written in the picture itself. */
function pngSize(address) {
  const file = readFileSync(`public${address}`);
  expect(file.subarray(1, 4).toString()).toBe('PNG');
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
}

describe('the installed app', () => {
  it('has every icon in the size that it says', () => {
    for (const icon of manifest.icons) {
      expect(existsSync(`public${icon.src}`), icon.src).toBe(true);
      if (icon.type === 'image/png') expect(pngSize(icon.src), icon.src).toBe(icon.sizes);
    }
  });

  it('has the icons that Android asks for', () => {
    const pngs = manifest.icons.filter((icon) => icon.type === 'image/png');
    const sizes = (purpose) => pngs.filter((icon) => icon.purpose === purpose).map((icon) => icon.sizes);
    expect(sizes('any')).toEqual(['192x192', '512x512']);
    expect(sizes('maskable')).toEqual(['512x512']);
  });

  it('has an icon for the iPhone', () => {
    const address = page.match(/<link rel="apple-touch-icon" href="([^"]+)"/)?.[1];
    expect(pngSize(address)).toBe('180x180');
  });

  it('stays the same app when its start page changes', () => {
    expect(manifest.id).toBe('/');
    expect(manifest.start_url).toBe('/');
  });

  it('has shortcuts to pages that exist', () => {
    const parsed = manifest.shortcuts.map((s) => readAddress(new URL(s.url, 'https://bensatutka.fi')));
    expect(parsed.map((p) => p.place.tab)).toEqual(['map', 'route', 'ranks']);
    expect(parsed[0].openReport).toBe(true);
  });
});
