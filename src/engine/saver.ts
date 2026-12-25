const PAUSE_MS = 800;
const RETRY_MS = 30_000;

/**
 * Saves the latest value once it has not changed for a moment. One save runs at a time, so an older
 * value cannot arrive after a newer one, and a value that could not be saved is tried again.
 */
export function createSaver<T>(options: { save: (value: T) => Promise<void>; onSaved: () => void }) {
  let waiting: { value: T } | null = null;
  let running: Promise<boolean> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function run(): Promise<boolean> {
    while (waiting) {
      const current: { value: T } = waiting;
      try {
        await options.save(current.value);
      } catch {
        if (waiting) schedule(RETRY_MS);
        return false;
      }
      if (waiting === current) {
        waiting = null;
        options.onSaved();
      }
    }
    return true;
  }

  /** Saves right away; true when nothing is left unsaved. */
  function flush(): Promise<boolean> {
    clearTimeout(timer);
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  }

  function schedule(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  }

  return {
    queue(value: T) {
      waiting = { value };
      schedule(PAUSE_MS);
    },
    flush,
    stop() {
      waiting = null;
      clearTimeout(timer);
    },
  };
}
