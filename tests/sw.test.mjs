import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://bensatutka.fi';
const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

const file = (body, type) => new Response(body, { headers: { 'content-type': type } });
const js = (body = 'export {}') => file(body, 'text/javascript');
const html = (body = '<html></html>') => file(body, 'text/html; charset=utf-8');

/** Runs the real service worker against in-memory caches and a scripted network. */
function startWorker(network, windows = []) {
  const handlers = {};
  const stores = new Map();
  const href = (key) => new URL(typeof key === 'string' ? key : key.url, ORIGIN).href;

  const openStore = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      match: async (key) => entries.get(href(key))?.clone(),
      put: async (key, response) => void entries.set(href(key), response),
      delete: async (key) => entries.delete(href(key)),
      keys: async () => [...entries.keys()].map((url) => ({ url })),
    };
  };
  const caches = {
    open: async (name) => openStore(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
  };
  const fetch = vi.fn(async (request, init) => network(new URL(href(request)).pathname, init));

  vm.runInNewContext(source, {
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type, handler) => (handlers[type] = handler),
      skipWaiting: () => undefined,
      clients: {
        claim: () => undefined,
        matchAll: async () => windows,
        openWindow: async (url) => void windows.push({ url }),
      },
    },
    caches,
    fetch,
    URL,
    Response,
    Request: class {
      constructor(input) {
        this.url = href(input);
        this.method = 'GET';
      }
    },
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (...args) => clearTimeout(...args),
  });

  const dispatch = async (type, extra = {}) => {
    const work = [];
    let answer;
    handlers[type]({
      ...extra,
      waitUntil: (promise) => work.push(promise),
      respondWith: (promise) => (answer = promise),
    });
    return { answer, settled: async () => { for (const promise of work) await promise; } };
  };
  const request = (path, options = {}) =>
    dispatch('fetch', {
      request: { url: new URL(path, ORIGIN).href, method: 'GET', mode: 'cors', ...options },
    });

  return { dispatch, request, fetch, stores, openStore, cached: (path) => [...stores.values()].find((s) => s.has(href(path)))?.get(href(path)) };
}

const never = () => new Promise(() => {});

describe('service worker', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('stores an app file and then serves it without the network', async () => {
    const sw = startWorker(() => js('one'));
    const first = await sw.request('/assets/index-abc.js');
    expect(await (await first.answer).text()).toBe('one');
    await first.settled();

    const second = await sw.request('/assets/index-abc.js');
    expect(await (await second.answer).text()).toBe('one');
    expect(sw.fetch).toHaveBeenCalledTimes(1);
  });

  it('asks again past the browser cache when a script comes back as HTML', async () => {
    const sw = startWorker((path, init) => (init?.cache === 'reload' ? js('real') : html()));
    const { answer, settled } = await sw.request('/assets/index-abc.js');
    expect(await (await answer).text()).toBe('real');
    await settled();
    expect(await sw.cached('/assets/index-abc.js').text()).toBe('real');
  });

  it('never stores HTML in place of an app file', async () => {
    const sw = startWorker(() => html());
    const { answer, settled } = await sw.request('/assets/gone-123.js');
    await answer;
    await settled();
    expect(sw.cached('/assets/gone-123.js')).toBeUndefined();
  });

  it('keeps the number of stored app files bounded', async () => {
    const sw = startWorker(() => js());
    for (let i = 0; i < 70; i++) {
      const { answer, settled } = await sw.request(`/assets/file-${i}.js`);
      await answer;
      await settled();
    }
    expect(sw.cached('/assets/file-0.js')).toBeUndefined();
    expect(sw.cached('/assets/file-69.js')).toBeDefined();
    expect(Math.max(...[...sw.stores.values()].map((s) => s.size))).toBeLessThanOrEqual(60);
  });

  it('never throws away a file that the stored page needs, however old it is', async () => {
    const start = html('<html><script src="/assets/vendor-old.js"></script></html>');
    const sw = startWorker((path) => (path === '/' ? start.clone() : js()));
    await (await sw.dispatch('install')).settled();
    for (let i = 0; i < 70; i++) {
      const { answer, settled } = await sw.request(`/assets/page-${i}.js`);
      await answer;
      await settled();
    }
    expect(sw.cached('/assets/vendor-old.js')).toBeDefined();
    expect(sw.cached('/assets/page-0.js')).toBeUndefined();
  });

  const page = (name) => html(`<html>${name}<script src="/assets/index-${name}.js"></script></html>`);

  it('makes the page and the files it names available offline on install', async () => {
    const sw = startWorker((path) => (path === '/' ? page('v1') : path.startsWith('/assets/') ? js() : file('{}', 'application/json')));
    await (await sw.dispatch('install')).settled();
    expect(sw.cached('/')).toBeDefined();
    expect(sw.cached('/assets/index-v1.js')).toBeDefined();
  });

  it('stores the station list together with the page, because the page names it', async () => {
    const start = html(
      '<html><link rel="modulepreload" crossorigin href="/assets/finlandStationsAll-x.js"><script src="/assets/index-v1.js"></script></html>'
    );
    const sw = startWorker((path) => (path === '/' ? start : js()));
    await (await sw.dispatch('install')).settled();
    expect(sw.cached('/assets/finlandStationsAll-x.js')).toBeDefined();
  });

  it('adds what is missing when the running app asks for it', async () => {
    let isUp = false;
    const sw = startWorker((path) => {
      if (!isUp) return Promise.reject(new TypeError('offline'));
      return path === '/' ? page('v1') : js();
    });
    await (await sw.dispatch('install')).settled();
    expect(sw.cached('/')).toBeUndefined();
    isUp = true;
    await (await sw.dispatch('message', { data: { keep: ['/assets/RadarView-a.js', '/rest/v1/profiles'] } })).settled();
    expect(sw.cached('/')).toBeDefined();
    expect(sw.cached('/assets/index-v1.js')).toBeDefined();
    expect(sw.cached('/assets/RadarView-a.js')).toBeDefined();
    expect(sw.cached('/rest/v1/profiles')).toBeUndefined();
  });

  it('does not store a page whose files cannot be stored', async () => {
    const sw = startWorker((path) => (path === '/' ? page('v1') : html()));
    await (await sw.dispatch('install')).settled();
    expect(sw.cached('/')).toBeUndefined();
  });

  const withStoredPage = async (later) => {
    let network = (path) => (path === '/' ? page('old') : path.startsWith('/assets/') ? js() : file('{}', 'application/json'));
    const sw = startWorker((...args) => network(...args));
    await (await sw.dispatch('install')).settled();
    network = later;
    return sw;
  };
  const open = (sw, path = '/?station=abc') => sw.request(path, { mode: 'navigate' });

  it('serves the newest page and keeps it for next time', async () => {
    const sw = await withStoredPage((path) => (path === '/' ? page('new') : js()));
    const { answer, settled } = await open(sw);
    expect(await (await answer).text()).toContain('new');
    await settled();
    expect(await sw.cached('/').text()).toContain('new');
  });

  it('opens the stored page when the network does not answer in 4 seconds', async () => {
    const sw = await withStoredPage(never);
    const { answer } = await open(sw);
    const shown = vi.fn();
    void answer.then(shown);
    await vi.advanceTimersByTimeAsync(3900);
    expect(shown).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(await (await answer).text()).toContain('old');
  });

  it('opens the stored page at once when offline or when the host fails', async () => {
    const offline = await withStoredPage(() => Promise.reject(new TypeError('offline')));
    expect(await (await (await open(offline)).answer).text()).toContain('old');
    const broken = await withStoredPage(() => new Response('oops', { status: 503 }));
    expect(await (await (await open(broken)).answer).text()).toContain('old');
  });

  it('shows a stored logo at once and refreshes it in the background', async () => {
    let version = 'v1';
    const sw = startWorker(() => file(version, 'image/svg+xml'));
    const first = await sw.request('/logos/st1.svg');
    await first.answer;
    await first.settled();
    version = 'v2';
    const second = await sw.request('/logos/st1.svg');
    expect(await (await second.answer).text()).toBe('v1');
    await second.settled();
    expect(await sw.cached('/logos/st1.svg').text()).toBe('v2');
  });

  it('leaves other sites and anything but GET alone', async () => {
    const sw = startWorker(() => js());
    expect((await sw.request('https://tile.openstreetmap.org/1/1/1.png')).answer).toBeUndefined();
    expect((await sw.request('/', { method: 'POST' })).answer).toBeUndefined();
  });

  it('removes the caches of earlier versions', async () => {
    const sw = startWorker(() => js());
    sw.openStore('bensatutka-v1');
    await (await sw.dispatch('activate')).settled();
    expect(sw.stores.has('bensatutka-v1')).toBe(false);
  });

  it('opens the app when a notification is tapped, or brings the open one to the front', async () => {
    const tap = async (windows) => {
      const notification = { close: vi.fn(), data: { url: '/?station=st1-tampere' } };
      const sw = startWorker(() => js(), windows);
      await (await sw.dispatch('notificationclick', { notification })).settled();
      expect(notification.close).toHaveBeenCalled();
    };
    const none = [];
    await tap(none);
    expect(none).toEqual([{ url: '/?station=st1-tampere' }]);

    const page = { focus: vi.fn() };
    const one = [page];
    await tap(one);
    expect(page.focus).toHaveBeenCalled();
    expect(one).toEqual([page]);
  });
});
