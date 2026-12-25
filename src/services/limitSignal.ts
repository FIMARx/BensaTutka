/**
 * A time limit for a request that also ends when `outer` is cancelled.
 *
 * AbortSignal.any() and AbortSignal.timeout() would do the same, but iOS 15 and Chrome 105 lack
 * them. A plain abort on purpose: supabase-js tries reads that "timed out" three more times, so
 * the app would wait for a minute.
 */
export function limitSignal(
  limitMs: number,
  outer?: AbortSignal | null
): { signal: AbortSignal; done: () => void } {
  const limit = new AbortController();
  const stop = () => limit.abort();
  const timer = setTimeout(stop, limitMs);
  if (outer?.aborted) stop();
  else outer?.addEventListener('abort', stop, { once: true });
  return {
    signal: limit.signal,
    done: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', stop);
    },
  };
}
