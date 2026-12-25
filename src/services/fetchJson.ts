import { limitSignal } from './limitSignal';

/** Fetches JSON. The limit covers the whole answer: a server can also stall after its first bytes. */
export async function fetchJson<T>(url: string, limitMs: number, init: RequestInit = {}): Promise<T> {
  const limit = limitSignal(limitMs, init.signal);
  try {
    const res = await fetch(url, { ...init, signal: limit.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    limit.done();
  }
}
