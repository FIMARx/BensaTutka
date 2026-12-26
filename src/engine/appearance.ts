export type AccentPresetId =
  | 'orange'
  | 'pink'
  | 'blue'
  | 'emerald'
  | 'purple'
  | 'red'
  | 'cyan'
  | 'amber'
  | 'custom';

export type SurfaceMoodId =
  | 'default'
  | 'amoled'
  | 'midnight'
  | 'sakura'
  | 'forest'
  | 'lavender'
  | 'warm';

export type FontPresetId =
  | 'bensatutka'
  | 'system'
  | 'rounded'
  | 'serif'
  | 'mono'
  | 'custom';

export type CornerStyleId = 'sharp' | 'balanced' | 'default' | 'round' | 'pill';

export interface AppearancePrefs {
  accent: AccentPresetId;
  customHex: string;
  surface: SurfaceMoodId;
  font: FontPresetId;
  customFont: string;
  corners: CornerStyleId;
}

export const APPEARANCE_STORAGE_KEY = 'bensatutka_v1_appearance';
export const APPEARANCE_CSS_STORAGE_KEY = 'bensatutka_v1_appearance_css';

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  accent: 'orange',
  customHex: '#FF6B1A',
  surface: 'default',
  font: 'bensatutka',
  customFont: '',
  corners: 'default',
};

export const ACCENT_HEX: Record<Exclude<AccentPresetId, 'custom'>, string> = {
  orange: '#FF6B1A',
  pink: '#EC4899',
  blue: '#3B82F6',
  emerald: '#10B981',
  purple: '#A855F7',
  red: '#EF4444',
  cyan: '#06B6D4',
  amber: '#F59E0B',
};

const SURFACES: Record<
  Exclude<SurfaceMoodId, 'default'>,
  {
    dark: [string, string, string, string, string];
    light: [string, string, string, string, string];
  }
> = {
  amoled: {
    dark: ['#000000', '#07080A', '#121418', '#1A1D24', '#161920'],
    light: ['#FFFFFF', '#FFFFFF', '#F3F4F6', '#E5E7EB', '#EDF0F3'],
  },
  midnight: {
    dark: ['#070E1A', '#0D1729', '#14223B', '#1C2E4F', '#182844'],
    light: ['#EFF4FC', '#FFFFFF', '#E6EEF9', '#D9E5F5', '#E2EBF8'],
  },
  sakura: {
    dark: ['#140B12', '#1D111A', '#291824', '#362030', '#2E1B28'],
    light: ['#FDF2F8', '#FFFFFF', '#FCE7F3', '#F9D6EA', '#FADEEF'],
  },
  forest: {
    dark: ['#08120E', '#0F1C17', '#162921', '#1F362C', '#1A2E25'],
    light: ['#F0F8F4', '#FFFFFF', '#E4F2EB', '#D4E9DE', '#DFEFE7'],
  },
  lavender: {
    dark: ['#0E0B18', '#161224', '#211B36', '#2C2447', '#261F3E'],
    light: ['#F5F3FF', '#FFFFFF', '#EDE9FE', '#DDD6FE', '#E7E1FD'],
  },
  warm: {
    dark: ['#120F0C', '#1A1612', '#26201A', '#332B23', '#2B241D'],
    light: ['#FAF6F0', '#FFFDF9', '#F2EBE0', '#E8DEC8', '#EFE7DA'],
  },
};

const FONT_STACKS: Record<Exclude<FontPresetId, 'bensatutka' | 'custom'>, [string, string]> = {
  system: [
    "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  ],
  rounded: [
    "ui-rounded, 'SF Pro Rounded', 'Trebuchet MS', system-ui, sans-serif",
    "ui-rounded, 'SF Pro Rounded', 'Trebuchet MS', system-ui, sans-serif",
  ],
  serif: [
    "Georgia, 'Iowan Old Style', 'Times New Roman', serif",
    "Georgia, 'Iowan Old Style', 'Times New Roman', serif",
  ],
  mono: [
    "ui-monospace, 'Cascadia Code', 'SFMono-Regular', Menlo, Consolas, monospace",
    "ui-monospace, 'Cascadia Code', 'SFMono-Regular', Menlo, Consolas, monospace",
  ],
};

const CORNER_RADII: Record<
  Exclude<CornerStyleId, 'default'>,
  [string, string, string, string, string, string]
> = {
  sharp: ['0px', '2px', '3px', '4px', '4px', '6px'],
  balanced: ['2px', '4px', '6px', '8px', '10px', '14px'],
  round: ['6px', '10px', '14px', '18px', '22px', '28px'],
  pill: ['8px', '14px', '20px', '9999px', '24px', '32px'],
};

const MANAGED_VARS = [
  '--bg-canvas',
  '--bg-surface',
  '--bg-elevated',
  '--bg-subtle',
  '--bg-hover',
  '--accent-primary',
  '--accent-primary-hover',
  '--accent-primary-soft',
  '--accent-primary-faint',
  '--accent-text',
  '--on-accent',
  '--font-sans',
  '--font-display',
  '--radius-xs',
  '--radius-sm',
  '--radius-md',
  '--radius-lg',
  '--radius-xl',
  '--radius-2xl',
] as const;

export function sanitizeHex(raw: string, fallback = '#FF6B1A'): string {
  const m = String(raw || '').trim().match(/^#?([0-9a-fA-F]{6})$/);
  return m ? `#${m[1].toUpperCase()}` : fallback;
}

export function sanitizeFontName(raw: string): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9\s\-_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = sanitizeHex(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const ch = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

function relLuminance([r, g, b]: [number, number, number]): number {
  const lin = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relLuminance(hexToRgb(hexA));
  const l2 = relLuminance(hexToRgb(hexB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function mixHex(hex: string, target: [number, number, number], ratio: number): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(
    r + (target[0] - r) * ratio,
    g + (target[1] - g) * ratio,
    b + (target[2] - b) * ratio
  );
}

/** Adjusts any user-chosen color to guarantee WCAG >= 4.5:1 text contrast on dark or light surfaces. */
export function computeAccessibleAccent(
  hex: string,
  mode: 'dark' | 'light',
  surfaceHex?: string
): {
  primary: string;
  hover: string;
  text: string;
  onAccent: string;
  soft: string;
  faint: string;
} {
  const base = sanitizeHex(hex);
  const bg = surfaceHex ?? (mode === 'dark' ? '#111316' : '#FFFFFF');

  // Primary fill: keep vibrant, darken slightly in light mode if super pale
  let primary = base;
  if (mode === 'light' && contrastRatio(primary, '#FFFFFF') < 3.0) {
    for (let step = 0.1; step <= 0.75; step += 0.08) {
      const candidate = mixHex(base, [17, 19, 22], step);
      if (contrastRatio(candidate, '#FFFFFF') >= 3.2) {
        primary = candidate;
        break;
      }
    }
  } else if (mode === 'dark' && contrastRatio(primary, '#111316') < 3.0) {
    for (let step = 0.1; step <= 0.75; step += 0.08) {
      const candidate = mixHex(base, [255, 255, 255], step);
      if (contrastRatio(candidate, '#111316') >= 3.2) {
        primary = candidate;
        break;
      }
    }
  }

  // Text token: strictly >= 4.6:1 against surface background
  let text = primary;
  const targetMix: [number, number, number] = mode === 'dark' ? [255, 255, 255] : [17, 19, 22];
  if (contrastRatio(text, bg) < 4.6) {
    for (let step = 0.08; step <= 0.92; step += 0.06) {
      const candidate = mixHex(primary, targetMix, step);
      if (contrastRatio(candidate, bg) >= 4.6) {
        text = candidate;
        break;
      }
    }
  }

  const onAccent =
    contrastRatio(primary, '#0B0C0E') >= contrastRatio(primary, '#FFFFFF')
      ? '#0B0C0E'
      : '#FFFFFF';

  const hover = mixHex(primary, mode === 'dark' ? [255, 255, 255] : [0, 0, 0], 0.14);
  const [r, g, b] = hexToRgb(primary);

  return {
    primary,
    hover,
    text,
    onAccent,
    soft: `rgba(${r}, ${g}, ${b}, ${mode === 'dark' ? '0.16' : '0.11'})`,
    faint: `rgba(${r}, ${g}, ${b}, ${mode === 'dark' ? '0.07' : '0.055'})`,
  };
}

export function resolveAppearanceTokens(
  prefs: AppearancePrefs,
  mode: 'dark' | 'light'
): Record<string, string> {
  const vars: Record<string, string> = {};

  let surfaceHex = mode === 'dark' ? '#111316' : '#FFFFFF';
  if (prefs.surface !== 'default' && SURFACES[prefs.surface]) {
    const [canvas, surface, elevated, subtle, hover] = SURFACES[prefs.surface][mode];
    vars['--bg-canvas'] = canvas;
    vars['--bg-surface'] = surface;
    vars['--bg-elevated'] = elevated;
    vars['--bg-subtle'] = subtle;
    vars['--bg-hover'] = hover;
    surfaceHex = surface;
  }

  if (prefs.accent !== 'orange') {
    const hex =
      prefs.accent === 'custom'
        ? sanitizeHex(prefs.customHex)
        : ACCENT_HEX[prefs.accent] ?? '#FF6B1A';
    const acc = computeAccessibleAccent(hex, mode, surfaceHex);
    vars['--accent-primary'] = acc.primary;
    vars['--accent-primary-hover'] = acc.hover;
    vars['--accent-primary-soft'] = acc.soft;
    vars['--accent-primary-faint'] = acc.faint;
    vars['--accent-text'] = acc.text;
    vars['--on-accent'] = acc.onAccent;
  }

  if (prefs.font === 'custom') {
    const safe = sanitizeFontName(prefs.customFont);
    if (safe) {
      const stack = `'${safe}', system-ui, -apple-system, 'Segoe UI', sans-serif`;
      vars['--font-sans'] = stack;
      vars['--font-display'] = stack;
    }
  } else if (prefs.font !== 'bensatutka' && FONT_STACKS[prefs.font]) {
    const [sans, display] = FONT_STACKS[prefs.font];
    vars['--font-sans'] = sans;
    vars['--font-display'] = display;
  }

  if (prefs.corners !== 'default' && CORNER_RADII[prefs.corners]) {
    const [xs, sm, md, lg, xl, x2] = CORNER_RADII[prefs.corners];
    vars['--radius-xs'] = xs;
    vars['--radius-sm'] = sm;
    vars['--radius-md'] = md;
    vars['--radius-lg'] = lg;
    vars['--radius-xl'] = xl;
    vars['--radius-2xl'] = x2;
  }

  return vars;
}

export function readStoredAppearance(): AppearancePrefs {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<AppearancePrefs>;
    return {
      accent: parsed.accent && (parsed.accent === 'custom' || parsed.accent in ACCENT_HEX)
        ? parsed.accent
        : 'orange',
      customHex: sanitizeHex(parsed.customHex ?? '#FF6B1A'),
      surface: parsed.surface && (parsed.surface === 'default' || parsed.surface in SURFACES)
        ? parsed.surface
        : 'default',
      font:
        parsed.font &&
        (parsed.font === 'bensatutka' || parsed.font === 'custom' || parsed.font in FONT_STACKS)
          ? parsed.font
          : 'bensatutka',
      customFont: sanitizeFontName(parsed.customFont ?? ''),
      corners:
        parsed.corners && (parsed.corners === 'default' || parsed.corners in CORNER_RADII)
          ? parsed.corners
          : 'default',
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function saveAppearance(prefs: AppearancePrefs): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(prefs));
    const dark = resolveAppearanceTokens(prefs, 'dark');
    const light = resolveAppearanceTokens(prefs, 'light');
    if (Object.keys(dark).length === 0 && Object.keys(light).length === 0) {
      localStorage.removeItem(APPEARANCE_CSS_STORAGE_KEY);
    } else {
      localStorage.setItem(APPEARANCE_CSS_STORAGE_KEY, JSON.stringify({ dark, light }));
    }
  } catch {
    // Ignore storage quota / private mode
  }
}

export function clearStoredAppearance(): void {
  try {
    localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    localStorage.removeItem(APPEARANCE_CSS_STORAGE_KEY);
  } catch {
    // Ignore
  }
  applyAppearance(DEFAULT_APPEARANCE, 'dark');
}

export function applyAppearance(prefs: AppearancePrefs, mode: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const tokens = resolveAppearanceTokens(prefs, mode);
  for (const key of MANAGED_VARS) {
    if (key in tokens) root.style.setProperty(key, tokens[key]);
    else root.style.removeProperty(key);
  }
}
