import { describe, expect, it } from 'vitest';
import { LOUNGE_EMOJIS, searchLoungeEmojis } from './emojiCatalog';

describe('Finnish-searchable Lounge emoji catalog', () => {
  it('returns the full catalog on empty search', () => {
    expect(searchLoungeEmojis('')).toHaveLength(LOUNGE_EMOJIS.length);
  });

  it('finds emojis by Finnish and English keywords', () => {
    expect(searchLoungeEmojis('bensa').some((e) => e.emoji === '⛽')).toBe(true);
    expect(searchLoungeEmojis('pakkanen').some((e) => e.emoji === '❄️')).toBe(true);
    expect(searchLoungeEmojis('expensive').some((e) => e.emoji === '💸')).toBe(true);
    expect(searchLoungeEmojis('kruunu').some((e) => e.emoji === '👑')).toBe(true);
  });
});
