// Lets BensaTutka start when a request hangs or the phone is offline.
// Changing a cache name makes every visitor start over with empty caches.
const PAGE_CACHE = 'bensatutka-page-v3';
const ASSET_CACHE = 'bensatutka-assets-v3';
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

/** Files that did not change for many updates are the oldest ones, and the stored page needs them. */
async function dropOldest(cache) {
  const files = await cache.keys();
  const tooMany = files.length - MAX_ASSETS;
  if (tooMany <= 0) return;
  const page = await (await caches.open(PAGE_CACHE)).match('/');
  const markup = page ? await page.text() : '';
  const spare = files.filter((f) => !markup.includes(new URL(f.url).pathname));
  await Promise.all(spare.slice(0, tooMany).map((f) => cache.delete(f)));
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

async function storeStartPage() {
  const response = await fetch('/', { cache: 'no-cache' });
  if (response.ok && isHtml(response)) await storePage(await caches.open(PAGE_CACHE), response);
}

/** Newest page from the network, or the stored one when that takes too long or fails. */
async function openPage(event) {
  const cache = await caches.open(PAGE_CACHE);
  const fromNetwork = fetch(event.request, { cache: 'no-cache' }).then((response) => {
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
  event.waitUntil(storeStartPage().catch(() => undefined));
});

// The running app names the files it has loaded. Some came before this worker was there, and the
// start page is missing when the connection broke during the installation.
self.addEventListener('message', (event) => {
  const names = event.data?.keep;
  if (!Array.isArray(names)) return;
  event.waitUntil(
    (async () => {
      const page = await (await caches.open(PAGE_CACHE)).match('/');
      if (!page) await storeStartPage();
      const saving = [];
      const files = names.filter((name) => String(name).startsWith('/assets/'));
      await Promise.all(files.map((name) => appFile(new Request(name), (p) => saving.push(p))));
      await Promise.all(saving);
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

self.addEventListener('push', (event) => {
  let payload = {
    title: 'BensaTutka',
    body: 'Uusi hintahälytys saatavilla.',
    url: '/',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = {
        title: String(parsed.title || payload.title),
        body: String(parsed.body || payload.body),
        url: String(parsed.url || payload.url),
      };
    }
  } catch {
    if (event.data) payload.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: payload.url },
    })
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
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') event.respondWith(openPage(event));
  else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(appFile(request, (saving) => event.waitUntil(saving.catch(() => undefined))));
  } else event.respondWith(staticFile(event));
});
