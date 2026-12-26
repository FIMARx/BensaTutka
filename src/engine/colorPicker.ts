/** Pure HSV ↔ Hex color math (ported from DigiKaveri engine). */

export interface HsvColor {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

export function clampUnit(n: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
}

export function isValidHex6(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(String(value || '').trim());
}

export function hexToHsv(hex: string): HsvColor {
  const clean = isValidHex6(hex) ? hex.trim() : '#ff6b1a';
  const n = parseInt(clean.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = !d
    ? 0
    : max === r
    ? ((g - b) / d) % 6
    : max === g
    ? (b - r) / d + 2
    : (r - g) / d + 4;
  return {
    h: (h * 60 + 360) % 360,
    s: max ? d / max : 0,
    v: max,
  };
}

export function hsvToHex({ h, s, v }: HsvColor): string {
  const hh = ((Number.isFinite(h) ? h : 0) % 360 + 360) % 360;
  const ss = clampUnit(s);
  const vv = clampUnit(v);
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  const [r, g, b] =
    hh < 60
      ? [c, x, 0]
      : hh < 120
      ? [x, c, 0]
      : hh < 180
      ? [0, c, x]
      : hh < 240
      ? [0, x, c]
      : hh < 300
      ? [x, 0, c]
      : [c, 0, x];
  return `#${[r, g, b]
    .map((u) => Math.round((u + m) * 255).toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}
