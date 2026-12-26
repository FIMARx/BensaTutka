import { describe, expect, it, vi } from 'vitest';
import type { LocalStore } from '../services/storage';
import type { PriceCheckRequest } from './priceCheck';
import {
  CHECK_QUEUE_MAX_ITEMS,
  clearQueuedChecks,
  createCheckQueueFlusher,
  enqueueCheck,
  readQueuedChecks,
} from './checkQueue';

const KEY = 'test_check_queue';
const NOW = 1_800_000_000_000;
const isoAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

function memoryStore(initial?: Record<string, unknown>): LocalStore {
  const map = new Map<string, unknown>(Object.entries(initial ?? {}));
  return {
    read<T>(key: string, fallback: T): T {
      return map.has(key) ? (map.get(key) as T) : fallback;
    },
    write(key: string, value: unknown) {
      map.set(key, value);
    },
    remove(key: string) {
      map.delete(key);
    },
  };
}

const sampleRequest = (stationId = 'st-1') => ({
  stationId,
  checks: [{ fuelType: '95E10' as const, answer: 'right' as const, reportId: 1 }],
  atStation: true,
  photo: false,
});

describe('checkQueue', () => {
  it('handles broken storage data safely without throwing', () => {
    const broken = memoryStore({ [KEY]: 'not-an-array' });
    expect(readQueuedChecks(broken, KEY)).toEqual([]);

    const mixed = memoryStore({
      [KEY]: [
        null,
        { id: 'bad' },
        {
          id: 'ok-1',
          driverId: 'driver-1',
          seenAt: isoAgo(5),
          request: sampleRequest(),
        },
      ],
    });
    expect(readQueuedChecks(mixed, KEY)).toHaveLength(1);
    expect(readQueuedChecks(mixed, KEY)[0].id).toBe('ok-1');
  });

  it('caps the queue at 10 waiting answers', () => {
    const store = memoryStore();
    for (let i = 0; i < 14; i++) {
      enqueueCheck(store, KEY, {
        driverId: 'driver-1',
        seenAt: isoAgo(1),
        request: sampleRequest(`st-${i}`),
      });
    }
    const queued = readQueuedChecks(store, KEY);
    expect(queued).toHaveLength(CHECK_QUEUE_MAX_ITEMS);
    expect(queued[0].request.stationId).toBe('st-4');
    expect(queued[queued.length - 1].request.stationId).toBe('st-13');
  });

  it('sends items one by one with seenAt, removes on ok or refusal, keeps on no_answer', async () => {
    const store = memoryStore();
    enqueueCheck(store, KEY, { driverId: 'd1', seenAt: isoAgo(5), request: sampleRequest('st-1') });
    enqueueCheck(store, KEY, { driverId: 'd1', seenAt: isoAgo(4), request: sampleRequest('st-2') });
    enqueueCheck(store, KEY, { driverId: 'd1', seenAt: isoAgo(3), request: sampleRequest('st-3') });

    const seenOrder: string[] = [];
    let activeCalls = 0;
    let maxConcurrent = 0;

    const send = vi.fn(async (req) => {
      activeCalls += 1;
      maxConcurrent = Math.max(maxConcurrent, activeCalls);
      await new Promise((r) => setTimeout(r, 5));
      seenOrder.push(`${req.stationId}@${req.seenAt}`);
      activeCalls -= 1;
      if (req.stationId === 'st-1') return { ok: true as const };
      if (req.stationId === 'st-2') return { ok: false as const, error: 'rate_limited' };
      return { ok: false as const, error: 'no_answer' };
    });

    const flusher = createCheckQueueFlusher({ store, key: KEY, send, now: () => NOW });
    const [first, second] = await Promise.all([flusher.flush('d1'), flusher.flush('d1')]);

    expect(maxConcurrent).toBe(1);
    expect(first).toEqual({
      sent: 1,
      refused: 1,
      expired: 0,
      remaining: 1,
      stationIds: ['st-1'],
    });
    expect(second.sent).toBe(0);
    expect(seenOrder).toHaveLength(3);
    expect(readQueuedChecks(store, KEY).map((q) => q.request.stationId)).toEqual(['st-3']);
  });

  it('deletes items older than 30 minutes without sending them', async () => {
    const store = memoryStore();
    enqueueCheck(store, KEY, { driverId: 'd1', seenAt: isoAgo(31), request: sampleRequest('old') });
    enqueueCheck(store, KEY, { driverId: 'd1', seenAt: isoAgo(20), request: sampleRequest('ok') });

    const send = vi.fn(async (_req: PriceCheckRequest) => ({ ok: true as const }));
    const flusher = createCheckQueueFlusher({ store, key: KEY, send, now: () => NOW });
    const res = await flusher.flush('d1');

    expect(res).toEqual({ sent: 1, refused: 0, expired: 1, remaining: 0, stationIds: ['ok'] });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]?.stationId).toBe('ok');
    expect(readQueuedChecks(store, KEY)).toEqual([]);
  });

  it('never sends answers belonging to another driver and clears cleanly on sign-out', async () => {
    const store = memoryStore();
    enqueueCheck(store, KEY, { driverId: 'd1', seenAt: isoAgo(2), request: sampleRequest('st-1') });

    const send = vi.fn(async () => ({ ok: true as const }));
    const flusher = createCheckQueueFlusher({ store, key: KEY, send, now: () => NOW });
    const res = await flusher.flush('d2');

    expect(res.sent).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(readQueuedChecks(store, KEY)).toHaveLength(1);

    clearQueuedChecks(store, KEY);
    expect(readQueuedChecks(store, KEY)).toEqual([]);
  });
});
