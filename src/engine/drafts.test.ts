import { describe, expect, it } from 'vitest';
import {
  DRAFT_MAX_AGE_MS,
  clearLocalDraft,
  readLocalDraft,
  writeLocalDraft,
  type DraftStorage,
} from './drafts';

function memoryStore(): DraftStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('Local auto-saved drafts', () => {
  it('saves, restores for the same user, rejects another user, and expires after 7 days', () => {
    const store = memoryStore();
    const t0 = 1_700_000_000_000;
    writeLocalDraft('lounge', 'user-1', '95E10 taas yli 2 euroa', t0, store);
    expect(readLocalDraft('lounge', 'user-1', t0 + 1000, store)).toBe('95E10 taas yli 2 euroa');
    expect(readLocalDraft('lounge', 'user-2', t0 + 1000, store)).toBe('');

    writeLocalDraft('lounge', 'user-1', 'Vanha luonnos', t0, store);
    expect(readLocalDraft('lounge', 'user-1', t0 + DRAFT_MAX_AGE_MS + 1, store)).toBe('');

    writeLocalDraft('lounge', 'user-1', 'Poistettava', t0, store);
    clearLocalDraft('lounge', store);
    expect(readLocalDraft('lounge', 'user-1', t0 + 10, store)).toBe('');
  });
});
