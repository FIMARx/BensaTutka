// Serves a finished build and answers for the database, so that the checks never touch real data.
// Plain Node 16: it runs inside the old Playwright images.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** Made-up prices for three real stations in Helsinki. */
function prices() {
  const updated_at = new Date(Date.now() - 20 * 60_000).toISOString();
  return [
    ['fi-n-404475753', 1.689],
    ['fi-n-60067916', 1.729],
    ['fi-n-1375995142', 1.799],
  ].map(([station_id, price]) => ({
    station_id,
    fuel_type: '95E10',
    price,
    previous_price: price,
    reporter_id: null,
    reporter_handle: 'Test driver',
    reporter_trust: 80,
    confirmations: 2,
    flags: 0,
    photo_verified: false,
    gps_verified: true,
    source: 'community',
    updated_at,
  }));
}

export function startStandIn({ dist, port }) {
  const root = resolve(dist);
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://stand-in').pathname);
    if (path.startsWith('/rest/v1/')) {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(path === '/rest/v1/station_prices' ? prices() : []));
    }
    // No offline copy here: requests that pass through a service worker can't be answered by the
    // checks in Safari and Firefox, and would reach the real servers. tests/sw.test.mjs covers it.
    if (path === '/sw.js') {
      res.statusCode = 404;
      return res.end();
    }
    // An empty page of the same site, to save settings before the app starts
    if (path === '/blank') {
      res.setHeader('Content-Type', TYPES['.html']);
      return res.end('<!doctype html><title>Blank</title>');
    }
    const file = join(root, path);
    const inside = file.startsWith(root + sep);
    const send = (name, body) => {
      res.setHeader('Content-Type', TYPES[extname(name)] ?? 'application/octet-stream');
      res.end(body);
    };
    try {
      if (!inside) throw new Error('outside the build');
      send(file, await readFile(file));
    } catch {
      // Unknown paths get the start page, like on the real host
      send('index.html', await readFile(join(root, 'index.html')));
    }
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () =>
      done({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })
    );
  });
}
