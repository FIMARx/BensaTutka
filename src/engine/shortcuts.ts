/** Desktop keyboard shortcuts state machine (ported from DigiKaveri shortcuts.js). */
import type { ActiveTab } from '../types/fuel';

export const SHORTCUT_CHORD_MS = 1500;

export const GO_SHORTCUTS: Record<string, ActiveTab> = {
  e: 'map',
  r: 'route',
  a: 'drive',
  t: 'radar',
  k: 'ranks',
  l: 'lounge',
  b: 'lounge',
  d: 'discounts',
  g: 'garage',
  s: 'settings',
};

export const NUMBER_SHORTCUTS: Record<string, ActiveTab> = {
  '1': 'map',
  '2': 'route',
  '3': 'radar',
  '4': 'ranks',
  '5': 'lounge',
  '6': 'discounts',
  '7': 'garage',
};

export interface ShortcutHelpItem {
  keys: string;
  fi: string;
  en: string;
}

export const SHORTCUT_HELP_ITEMS: readonly ShortcutHelpItem[] = [
  { keys: '/', fi: 'Hae asemaa tai kaupunkia', en: 'Focus station search' },
  { keys: 'r', fi: 'Ilmoita hinta', en: 'Report a price' },
  { keys: '1 – 7', fi: 'Vaihda näkymää (Asemat → Autotalli)', en: 'Switch tabs (Explore → Garage)' },
  { keys: 'g l', fi: 'Avaa Bensabaari', en: 'Open Driver Lounge' },
  { keys: 'g s', fi: 'Avaa Asetukset', en: 'Open Settings' },
  { keys: '?', fi: 'Näytä pikanäppäimet', en: 'Show keyboard shortcuts' },
];

export interface ShortcutState {
  armedAt: number;
}

export interface ShortcutResult {
  state: ShortcutState;
  tab: ActiveTab | null;
  action: 'search' | 'report' | 'help' | null;
}

export function shortcutStep(state: ShortcutState, key: string, now = Date.now()): ShortcutResult {
  const armed = state.armedAt > 0 && now - state.armedAt <= SHORTCUT_CHORD_MS;
  const k = String(key || '');
  const low = k.toLowerCase();

  if (armed) {
    const target = GO_SHORTCUTS[low] ?? null;
    return { state: { armedAt: 0 }, tab: target, action: null };
  }
  if (low === 'g') {
    return { state: { armedAt: now }, tab: null, action: null };
  }
  if (NUMBER_SHORTCUTS[k]) {
    return { state: { armedAt: 0 }, tab: NUMBER_SHORTCUTS[k], action: null };
  }
  if (k === '/') {
    return { state: { armedAt: 0 }, tab: null, action: 'search' };
  }
  if (low === 'r') {
    return { state: { armedAt: 0 }, tab: null, action: 'report' };
  }
  if (k === '?') {
    return { state: { armedAt: 0 }, tab: null, action: 'help' };
  }
  return { state: { armedAt: 0 }, tab: null, action: null };
}

export function shouldHandleShortcutEvent(e: {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const el = e.target as HTMLElement | null;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''))) {
    return false;
  }
  if (typeof document !== 'undefined' && document.querySelector('[role="dialog"][aria-modal="true"]')) {
    return false;
  }
  return true;
}
