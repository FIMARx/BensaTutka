import type { Loadable } from '../engine/loadable';
import { connection } from './connection';

/** Loads the pages that were not opened yet, one after the other, so that they open at once. */
export async function loadAhead(parts: Loadable<unknown>[], savesData: boolean): Promise<void> {
  if (savesData) return;
  for (const part of parts) {
    if ((await part.load()) === null) return;
  }
}

/** Resolves once the offline copy receives what the app loads, or when it does not come. */
function offlineCopyIsReady(): Promise<void> {
  const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!worker || worker.controller) return Promise.resolve();
  return new Promise((resolve) => {
    worker.addEventListener('controllerchange', () => resolve(), { once: true });
    window.setTimeout(resolve, 30_000);
  });
}

/**
 * Files that came before the offline copy was there are missing in it. The browser still has them,
 * so asking again costs no data.
 */
function handOverEarlierFiles(worker: ServiceWorker): void {
  const { origin } = window.location;
  const names = performance.getEntriesByType('resource').map((entry) => entry.name);
  const files = names.filter((n) => n.startsWith(`${origin}/assets/`)).map((n) => n.slice(origin.length));
  worker.postMessage({ keep: [...new Set(files)] });
}

/** Call once the first view is there. Afterwards every page also opens without a connection. */
export async function prepareForLater(parts: Loadable<unknown>[]): Promise<void> {
  await offlineCopyIsReady();
  const worker = (navigator.serviceWorker as ServiceWorkerContainer | undefined)?.controller;
  if (worker) handOverEarlierFiles(worker);
  await loadAhead(parts, connection()?.saveData === true);
}
