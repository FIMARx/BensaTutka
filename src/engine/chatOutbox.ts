/** Offline-proof chat outbox (adapted from DigiKaveri engine).
 *  Keeps unsent Lounge messages in localStorage with idempotent UUIDs so messages
 *  never vanish on spotty highway 4G/5G and never duplicate on retry. */

import type { ChatPollDraft, ChatReplyRef, ChatStationAttachment } from './chat';

export const OUTBOX_KEY_PREFIX = 'bensatutka:chat-outbox:';
export const OUTBOX_MAX_ITEMS = 25;
export const OUTBOX_TOO_OLD_MS = 24 * 3_600_000;
export const OUTBOX_RETRY_DELAYS_MS = [4_000, 8_000, 15_000, 30_000, 60_000] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OutboxItemState = 'sending' | 'waiting' | 'failed';

export interface OutboxItem {
  clientUid: string;
  body: string;
  attachment: ChatStationAttachment | null;
  replyTo: ChatReplyRef | null;
  poll: ChatPollDraft | null;
  createdAt: string;
  state: OutboxItemState;
  errorCode?: string | null;
}

export function newClientUid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    }
  } catch {
    // fallback below
  }
  const hex = (len: number) =>
    Array.from({ length: len }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}

export function cleanOutbox(raw: unknown, now = Date.now()): OutboxItem[] {
  if (!Array.isArray(raw)) return [];
  const valid: OutboxItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.clientUid !== 'string' || !UUID_RE.test(rec.clientUid)) continue;
    if (typeof rec.body !== 'string' || !rec.body.trim()) continue;
    if (typeof rec.createdAt !== 'string' || Number.isNaN(Date.parse(rec.createdAt))) continue;
    const tooOld = now - Date.parse(rec.createdAt) > OUTBOX_TOO_OLD_MS;
    valid.push({
      clientUid: rec.clientUid,
      body: rec.body.slice(0, 200),
      attachment: (rec.attachment as ChatStationAttachment | null) ?? null,
      replyTo: (rec.replyTo as ChatReplyRef | null) ?? null,
      poll: (rec.poll as ChatPollDraft | null) ?? null,
      createdAt: rec.createdAt,
      state: rec.state === 'failed' || tooOld ? 'failed' : 'waiting',
      errorCode: typeof rec.errorCode === 'string' ? rec.errorCode : null,
    });
  }
  return valid.slice(-OUTBOX_MAX_ITEMS);
}

export function isTransientSendError(code: string): boolean {
  return code === 'no_answer' || code === 'offline';
}

export function nextRetryDelay(attempt: number): number {
  const idx = Math.max(0, Math.min(OUTBOX_RETRY_DELAYS_MS.length - 1, attempt));
  return OUTBOX_RETRY_DELAYS_MS[idx];
}

export function readStoredOutbox(userId: string, now = Date.now()): OutboxItem[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(OUTBOX_KEY_PREFIX + userId);
    if (!raw) return [];
    return cleanOutbox(JSON.parse(raw), now);
  } catch {
    return [];
  }
}

export function writeStoredOutbox(userId: string, items: OutboxItem[]): void {
  if (!userId) return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(OUTBOX_KEY_PREFIX + userId);
    } else {
      localStorage.setItem(OUTBOX_KEY_PREFIX + userId, JSON.stringify(items.slice(-OUTBOX_MAX_ITEMS)));
    }
  } catch {
    // ignore storage quota errors
  }
}
