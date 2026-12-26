/** Local auto-saved drafts with 7-day expiry (ported from DigiKaveri drafts.js). */

export const DRAFT_KEY_PREFIX = 'bensatutka:draft:';
export const DRAFT_MAX_AGE_MS = 7 * 86_400_000;

interface StoredDraft {
  userId: string;
  text: string;
  savedAt: number;
}

export interface DraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): DraftStorage | null {
  try {
    return typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function'
      ? localStorage
      : null;
  } catch {
    return null;
  }
}

export function readLocalDraft(
  scope: string,
  userId: string,
  now = Date.now(),
  store: DraftStorage | null = defaultStorage()
): string {
  if (!scope || !userId || !store) return '';
  try {
    const raw = store.getItem(DRAFT_KEY_PREFIX + scope);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    if (
      parsed.userId !== userId ||
      typeof parsed.text !== 'string' ||
      typeof parsed.savedAt !== 'number' ||
      now - parsed.savedAt > DRAFT_MAX_AGE_MS
    ) {
      store.removeItem(DRAFT_KEY_PREFIX + scope);
      return '';
    }
    return parsed.text;
  } catch {
    return '';
  }
}

export function writeLocalDraft(
  scope: string,
  userId: string,
  text: string,
  now = Date.now(),
  store: DraftStorage | null = defaultStorage()
): void {
  if (!scope || !userId || !store) return;
  try {
    if (!text.trim()) {
      store.removeItem(DRAFT_KEY_PREFIX + scope);
      return;
    }
    const entry: StoredDraft = { userId, text: text.slice(0, 500), savedAt: now };
    store.setItem(DRAFT_KEY_PREFIX + scope, JSON.stringify(entry));
  } catch {
    // ignore private browsing / quota errors
  }
}

export function clearLocalDraft(
  scope: string,
  store: DraftStorage | null = defaultStorage()
): void {
  if (!scope || !store) return;
  try {
    store.removeItem(DRAFT_KEY_PREFIX + scope);
  } catch {
    // ignore
  }
}
