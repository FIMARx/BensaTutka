const RETRY_DELAYS_MS = [15_000, 30_000, 60_000];
const OLD_AFTER_MS = 120_000;
/** The browser and the Supabase client also try again by themselves, together for over 20 seconds. */
const SLOW_AFTER_MS = 6_000;

/** Loads something, keeps trying while that fails, and loads it again when an old page is reopened. */
export function createAutoRefresh(options: {
  load: () => Promise<void>;
  onStatus?: (status: 'connected' | 'offline') => void;
}) {
  let running: Promise<void> | null = null;
  let next: Promise<void> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let slowTimer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let loadedAt = -Infinity;
  let stopped = false;

  async function run() {
    clearTimeout(retryTimer);
    slowTimer = setTimeout(() => options.onStatus?.('offline'), SLOW_AFTER_MS);
    try {
      await options.load();
      if (stopped) return;
      failures = 0;
      loadedAt = Date.now();
      options.onStatus?.('connected');
    } catch {
      if (stopped) return;
      retryTimer = setTimeout(refresh, RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)]);
      failures += 1;
      options.onStatus?.('offline');
    } finally {
      clearTimeout(slowTimer);
    }
  }

  /** Loads now. If a load is already running it may have missed the change, so one more follows it. */
  function refresh(): Promise<void> {
    if (stopped) return Promise.resolve();
    if (running) {
      next ??= running.then(() => {
        next = null;
        return refresh();
      });
      return next;
    }
    running = run().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    refresh,
    /** Call when the page becomes visible or the connection returns. */
    wake() {
      if (!running && (failures > 0 || Date.now() - loadedAt > OLD_AFTER_MS)) void refresh();
    },
    stop() {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(slowTimer);
    },
  };
}

/** Calls back when the page is opened again or the connection returns. */
export function onPageWake(callback: () => void): () => void {
  const onVisible = () => {
    if (document.visibilityState === 'visible') callback();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', callback);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', callback);
  };
}
