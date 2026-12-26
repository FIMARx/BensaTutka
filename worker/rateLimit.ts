/** IPv6 /64-aware sliding-window rate limiter for Cloudflare Workers (ported from DigiKaveri). */

/** Normalizes IPv4 to itself and IPv6 to its /64 prefix so mobile IPv6 rotation can't bypass limits. */
export function networkOf(ip: string | null | undefined): string {
  const address = String(ip ?? '').trim().toLowerCase();
  if (!address) return 'unknown';
  if (!address.includes(':')) return address;
  const v4 = /:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (v4) return v4[1];
  const [head, tail] = address.split('::').map((part) => part.split(':').filter(Boolean));
  const groups =
    tail !== undefined
      ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail]
      : head;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/** Soft per-isolate sliding window limiter (`max` requests per `windowMs` per normalized network). */
export function createRateLimit(max: number, windowMs: number) {
  const seen = new Map<string, number[]>();
  return (address: string | null | undefined, now = Date.now()): boolean => {
    const key = networkOf(address);
    const times = (seen.get(key) ?? []).filter((t) => now - t < windowMs);
    if (times.length >= max) {
      seen.set(key, times);
      return false;
    }
    times.push(now);
    seen.set(key, times);
    if (seen.size > 2000) {
      for (const [k, v] of seen) {
        if (now - v[v.length - 1] >= windowMs) seen.delete(k);
      }
    }
    return true;
  };
}
