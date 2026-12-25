import { withTimeout } from './withTimeout';

/**
 * Why a part of the app is missing. After an update the server no longer has the files of the
 * version that is still open; only a reload helps then.
 */
export type LoadProblem = 'updated' | 'offline';

export interface LoadState<T> {
  value: T | null;
  problem: LoadProblem | null;
}

export interface Loadable<T> {
  state(): LoadState<T>;
  /** Starts loading, or goes on with it. Null when it did not work; the state says why. */
  load(): Promise<T | null>;
  subscribe(listener: () => void): () => void;
}

const PATIENCE_MS = 20_000;

/** A part of the app that is loaded when it is first needed. It never fails silently. */
export function createLoadable<T>(
  ask: () => Promise<T>,
  isServerReachable: () => Promise<boolean>
): Loadable<T> {
  let state: LoadState<T> = { value: null, problem: null };
  let running: Promise<T | null> | null = null;
  const listeners = new Set<() => void>();

  const set = (next: LoadState<T>) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };

  async function run(): Promise<T | null> {
    if (state.problem) set({ value: null, problem: null });
    const arriving = ask();
    // Also when it comes after we stopped waiting
    arriving.then(
      (value) => set({ value, problem: null }),
      () => undefined
    );
    let failed = false;
    arriving.catch(() => (failed = true));
    try {
      return await withTimeout(arriving, PATIENCE_MS);
    } catch {
      // A file that hangs is a slow connection, whatever else the server answers
      const problem = failed && (await isServerReachable()) ? 'updated' : 'offline';
      if (state.value === null) set({ value: null, problem });
      return state.value;
    }
  }

  return {
    state: () => state,
    load() {
      if (state.value !== null) return Promise.resolve(state.value);
      running ??= run().finally(() => (running = null));
      return running;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
