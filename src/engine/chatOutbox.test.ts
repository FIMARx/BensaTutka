import { describe, expect, it } from 'vitest';
import {
  cleanOutbox,
  isTransientSendError,
  newClientUid,
  nextRetryDelay,
} from './chatOutbox';

describe('Offline-proof chat outbox', () => {
  it('generates valid RFC 4122 UUIDs', () => {
    const uid = newClientUid();
    expect(uid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it('cleans stored items and marks messages older than 24h as failed instead of auto-sending', () => {
    const now = Date.parse('2026-12-27T12:00:00.000Z');
    const freshUid = '11111111-1111-4111-8111-111111111111';
    const staleUid = '22222222-2222-4222-8222-222222222222';
    const items = cleanOutbox(
      [
        { clientUid: 'bad', body: 'drop me', createdAt: '2026-12-27T11:55:00.000Z', state: 'sending' },
        { clientUid: freshUid, body: 'Espoo 1,896', createdAt: '2026-12-27T11:50:00.000Z', state: 'sending' },
        { clientUid: staleUid, body: 'Eilinen hinta', createdAt: '2026-12-25T10:00:00.000Z', state: 'waiting' },
      ],
      now
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ clientUid: freshUid, state: 'waiting' });
    expect(items[1]).toMatchObject({ clientUid: staleUid, state: 'failed' });
  });

  it('distinguishes transient network errors from moderation rejections and backs off', () => {
    expect(isTransientSendError('no_answer')).toBe(true);
    expect(isTransientSendError('no_politics')).toBe(false);
    expect(nextRetryDelay(0)).toBe(4000);
    expect(nextRetryDelay(10)).toBe(60000);
  });
});
