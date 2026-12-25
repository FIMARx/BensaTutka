/** Fetches JSON. The limit covers the whole answer: a server can also stall after its first bytes. */
export async function fetchJson<T>(url: string, limitMs: number, init: RequestInit = {}): Promise<T> {
  const limit = AbortSignal.timeout(limitMs);
  const res = await fetch(url, {
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, limit]) : limit,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}
