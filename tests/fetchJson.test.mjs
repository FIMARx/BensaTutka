import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fetchJson } from '../src/services/fetchJson.ts';

/** A real server, because the bug was in how a half-sent answer is read. */
let server;
let base;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/stalls') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.write('{"ok":');
      return; // never finishes
    }
    if (req.url === '/broken') {
      res.writeHead(503).end('{}');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe('fetchJson', () => {
  it('returns the parsed answer', async () => {
    await expect(fetchJson(`${base}/fine`, 2000)).resolves.toEqual({ ok: true });
  });

  it('gives up when the answer starts but never ends', async () => {
    const started = Date.now();
    await expect(fetchJson(`${base}/stalls`, 150)).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it('rejects an error status', async () => {
    await expect(fetchJson(`${base}/broken`, 2000)).rejects.toThrow('503');
  });

  it('stops when the caller cancels', async () => {
    const caller = new AbortController();
    const answer = fetchJson(`${base}/stalls`, 60_000, { signal: caller.signal });
    setTimeout(() => caller.abort(), 50);
    await expect(answer).rejects.toThrow();
  });
});

describe('fetchJson without AbortSignal.any and AbortSignal.timeout (iOS 15, Chrome 105)', () => {
  const { any, timeout } = AbortSignal;
  beforeAll(() => {
    AbortSignal.any = undefined;
    AbortSignal.timeout = undefined;
  });
  afterAll(() => {
    AbortSignal.any = any;
    AbortSignal.timeout = timeout;
  });

  it('returns the answer', async () => {
    await expect(fetchJson(`${base}/fine`, 2000)).resolves.toEqual({ ok: true });
  });

  it('gives up when the answer never ends', async () => {
    await expect(fetchJson(`${base}/stalls`, 150)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('does not start when the caller has already cancelled', async () => {
    const caller = new AbortController();
    caller.abort();
    await expect(fetchJson(`${base}/fine`, 2000, { signal: caller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
