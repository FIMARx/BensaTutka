import { describe, expect, it } from 'vitest';
import {
  CHAT_EMOJIS,
  CHAT_MAX_LENGTH,
  describeChatError,
  formatChatTime,
  formatMuteRemaining,
  isChatMuted,
  sanitizeChatDraft,
} from './chat';

describe('Driver Lounge chat helpers', () => {
  it('exposes the 4 allowed reaction emojis and 200-char cap', () => {
    expect(CHAT_EMOJIS).toEqual(['🔥', '💀', '⛽', '😂']);
    expect(CHAT_MAX_LENGTH).toBe(200);
  });

  it('normalizes whitespace and clamps drafts to 200 characters', () => {
    expect(sanitizeChatDraft('  Espoo   1,896   €/L  \n  taas!  ')).toBe('Espoo 1,896 €/L taas!');
    const long = 'a'.repeat(250);
    expect(sanitizeChatDraft(long)).toHaveLength(200);
  });

  it('formats relative timestamps in Finnish and English', () => {
    const now = Date.parse('2026-12-26T20:00:00.000Z');
    expect(formatChatTime('2026-12-26T19:59:40.000Z', 'fi', now)).toBe('nyt');
    expect(formatChatTime('2026-12-26T19:59:40.000Z', 'en', now)).toBe('now');
    expect(formatChatTime('2026-12-26T19:45:00.000Z', 'fi', now)).toBe('15 min');
    expect(formatChatTime('2026-12-26T19:45:00.000Z', 'en', now)).toBe('15m');
    expect(formatChatTime('2026-12-26T17:00:00.000Z', 'fi', now)).toBe('3 t');
    expect(formatChatTime('2026-12-26T17:00:00.000Z', 'en', now)).toBe('3h');
  });

  it('detects active mutes and formats remaining duration', () => {
    const now = Date.parse('2026-12-26T20:00:00.000Z');
    expect(isChatMuted(null, now)).toBe(false);
    expect(isChatMuted('2026-12-26T19:00:00.000Z', now)).toBe(false);
    expect(isChatMuted('2026-12-27T08:00:00.000Z', now)).toBe(true);
    expect(formatMuteRemaining('2026-12-27T08:00:00.000Z', 'fi', now)).toBe('12 t');
    expect(formatMuteRemaining('2026-12-26T20:30:00.000Z', 'en', now)).toBe('30 min');
  });

  it('returns clear Finnish and English copy for moderation error codes', () => {
    expect(describeChatError('no_politics', 'fi')).toContain('politiikkaa');
    expect(describeChatError('hate_or_slur', 'en')).toContain('hate speech');
    expect(describeChatError('no_links', 'fi')).toContain('Linkit');
    expect(describeChatError('needs_first_report', 'en')).toContain('1 fuel price');
    expect(describeChatError('chat_paused', 'fi')).toContain('tauolla');
  });
});
