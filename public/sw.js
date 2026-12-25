// Lets BensaTutka start when a request hangs or the phone is offline.
// Changing a cache name makes every visitor start over with empty caches.
const PAGE_CACHE = 'bensatutka-page-v2';
const ASSET_CACHE = 'bensatutka-assets-v2';
const PAGE_TIMEOUT_MS = 4000;
const MAX_ASSETS = 60;

const isHtml = (response) => (response.headers.get('content-type') ?? '').includes('text/html');

/**
 * Files under /assets/ carry a content hash in their name, so a stored copy is always right.
 * `keep` receives the promise of storing the file.
 */
async function appFile(request, keep) {
  const cache = await caches.open(ASSET_CACHE);
  const stored = await cache.match(request);
  if (stored) return stored;

  let response = await fetch(request);
  // The host answers unknown paths with the start page and status 200. That must never be kept as
  // a script, so ask once more past the browser's own cache.
  if (isHtml(response)) response = await fetch(request, { cache: 'reload' });
  if (response.ok && !isHtml(response)) {
    keep(cache.put(request, response.clone()).then(() => dropOldest(cache)));
  }
  return response;
}

async function dropOldest(cache) {
  const files = await cache.keys();
  await Promise.all(files.slice(0, Math.max(0, files.length - MAX_ASSETS)).map((f) => cache.delete(f)));
}

/** Stores the page only once the files it needs are stored too, so a stored page can always start. */
async function storePage(cache, response) {
  const markup = await response.clone().text();
  const names = [...new Set(markup.match(/\/assets\/[\w.-]+\.(?:js|css)/g) ?? [])];
  const saving = [];
  const files = await Promise.all(names.map((name) => appFile(new Request(name), (p) => saving.push(p))));
  await Promise.all(saving);
  if (files.every((f) => f.ok && !isHtml(f))) await cache.put('/', response);
}

/** Newest page from the network, or the stored one when that takes too long or fails. */
async function openPage(event) {
  const cache = await caches.open(PAGE_CACHE);
  const fromNetwork = fetch(event.request).then((response) => {
    if (response.ok && isHtml(response)) {
      event.waitUntil(storePage(cache, response.clone()).catch(() => undefined));
    }
    return response;
  });
  const stored = await cache.match('/');
  if (!stored) return fromNetwork;

  const quietly = fromNetwork.catch(() => undefined);
  event.waitUntil(quietly);
  const tooSlow = new Promise((resolve) => setTimeout(resolve, PAGE_TIMEOUT_MS));
  const answer = await Promise.race([quietly, tooSlow]);
  return answer && answer.status < 500 ? answer : stored;
}

/** Logos, icon and manifest: the stored copy at once, refreshed for next time. */
async function staticFile(event) {
  const cache = await caches.open(PAGE_CACHE);
  const stored = await cache.match(event.request);
  const fromNetwork = fetch(event.request).then((response) => {
    if (response.ok && !isHtml(response)) {
      event.waitUntil(cache.put(event.request, response.clone()));
    }
    return response;
  });
  if (!stored) return fromNetwork;
  event.waitUntil(fromNetwork.catch(() => undefined));
  return stored;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const response = await fetch('/', { cache: 'no-cache' });
      if (response.ok && isHtml(response)) await storePage(await caches.open(PAGE_CACHE), response);
    })().catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n !== PAGE_CACHE && n !== ASSET_CACHE).map((n) => caches.delete(n))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  const { notification } = event;
  notification.close();
  event.waitUntil(
    (async () => {
      const [page] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      await (page ? page.focus() : self.clients.openWindow(notification.data?.url ?? '/'));
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') event.respondWith(openPage(event));
  else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(appFile(request, (saving) => event.waitUntil(saving.catch(() => undefined))));
  } else event.respondWith(staticFile(event));
});
