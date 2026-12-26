import type { LocalStore } from '../services/storage';
import type { PriceCheckRequest } from './priceCheck';

export const CHECK_QUEUE_MAX_ITEMS = 10;
export const CHECK_QUEUE_MAX_AGE_MS = 30 * 60_000;

export interface QueuedCheck {
  id: string;
  driverId: string;
  seenAt: string;
  request: Omit<PriceCheckRequest, 'seenAt'>;
}

export interface FlushSummary {
  sent: number;
  refused: number;
  expired: number;
  remaining: number;
  stationIds: string[];
}

function isValidQueuedCheck(raw: unknown): raw is QueuedCheck {
  if (!raw || typeof raw !== 'object') return false;
  const item = raw as Record<string, unknown>;
  if (
    typeof item.id !== 'string' ||
    typeof item.driverId !== 'string' ||
    typeof item.seenAt !== 'string' ||
    !Number.isFinite(Date.parse(item.seenAt))
  ) {
    return false;
  }
  const req = item.request as Record<string, unknown> | null;
  if (
    !req ||
    typeof req !== 'object' ||
    typeof req.stationId !== 'string' ||
    !Array.isArray(req.checks) ||
    req.checks.length === 0 ||
    typeof req.atStation !== 'boolean' ||
    typeof req.photo !== 'boolean'
  ) {
    return false;
  }
  return true;
}

export function readQueuedChecks(store: LocalStore, key: string): QueuedCheck[] {
  const raw = store.read<unknown>(key, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isValidQueuedCheck).slice(-CHECK_QUEUE_MAX_ITEMS);
}

let seq = 0;

export function enqueueCheck(
  store: LocalStore,
  key: string,
  entry: Omit<QueuedCheck, 'id'>
): QueuedCheck[] {
  const current = readQueuedChecks(store, key);
  const nextItem: QueuedCheck = {
    ...entry,
    id: `${Date.now()}-${++seq}`,
  };
  const next = [...current, nextItem].slice(-CHECK_QUEUE_MAX_ITEMS);
  store.write(key, next);
  return next;
}

export function clearQueuedChecks(store: LocalStore, key: string): void {
  store.remove(key);
}

function writeOrClear(store: LocalStore, key: string, items: QueuedCheck[]): void {
  if (items.length === 0) store.remove(key);
  else store.write(key, items);
}

/**
 * Sends queued price checks one at a time, never two at once.
 * Removes an item on any real server answer (accepted or refused); keeps it only on `no_answer`.
 */
export function createCheckQueueFlusher(options: {
  store: LocalStore;
  key: string;
  send: (req: PriceCheckRequest) => Promise<{ ok: true } | { ok: false; error: string }>;
  now?: () => number;
}) {
  const { store, key, send, now = () => Date.now() } = options;
  let running = false;

  async function flush(driverId: string): Promise<FlushSummary> {
    if (running) {
      return {
        sent: 0,
        refused: 0,
        expired: 0,
        remaining: readQueuedChecks(store, key).length,
        stationIds: [],
      };
    }
    running = true;
    let sent = 0;
    let refused = 0;
    let expired = 0;
    const stationIds: string[] = [];

    try {
      const snapshot = readQueuedChecks(store, key);
      for (const item of snapshot) {
        if (item.driverId !== driverId) continue;

        const ageMs = now() - Date.parse(item.seenAt);
        if (!Number.isFinite(ageMs) || ageMs > CHECK_QUEUE_MAX_AGE_MS) {
          expired += 1;
          const rest = readQueuedChecks(store, key).filter((q) => q.id !== item.id);
          writeOrClear(store, key, rest);
          continue;
        }

        const answer = await send({ ...item.request, seenAt: item.seenAt });
        if (!answer.ok && answer.error === 'no_answer') {
          break;
        }

        const rest = readQueuedChecks(store, key).filter((q) => q.id !== item.id);
        writeOrClear(store, key, rest);

        if (answer.ok) {
          sent += 1;
          stationIds.push(item.request.stationId);
        } else {
          refused += 1;
        }
      }

      return {
        sent,
        refused,
        expired,
        remaining: readQueuedChecks(store, key).length,
        stationIds,
      };
    } finally {
      running = false;
    }
  }

  return { flush };
}
