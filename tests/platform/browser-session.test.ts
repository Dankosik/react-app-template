import { once } from 'node:events';
import { createServer } from 'node:http';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { requestWithSession } from '../../src/platform/browser-session';

const server = createServer((request, response) => {
  if (request.url === '/redirect') {
    response.writeHead(307, { Location: '/logout' }).end();
  } else if (request.url === '/logout' && request.method === 'POST' && request.headers['x-marker']) {
    response.writeHead(204).end();
  } else if (request.url === '/signed-out') {
    response.writeHead(401, { 'Content-Type': 'application/problem+json' }).end('{"code":"expired"}');
  } else if (request.url === '/slow') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.write('{');
    server.emit('startedBody');
  } else {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end('private diagnostic');
  }
});

let origin: string;
beforeAll(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP');
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});

const read = { method: 'GET', timeoutMs: 2000 } as const;
const write = { method: 'POST', headers: { 'X-Marker': '1' }, timeoutMs: 2000 } as const;

test('exposes HTTP problems and empty confirmations to the decoder and refuses redirected writes', async () => {
  const decode = (status: number, body: unknown) => ({ status, body });
  await expect(requestWithSession(`${origin}/signed-out`, read, decode)).resolves.toStrictEqual({
    status: 401,
    body: { code: 'expired' },
  });
  await expect(requestWithSession(`${origin}/logout`, write, decode)).resolves.toStrictEqual({
    status: 204,
    body: undefined,
  });
  await expect(requestWithSession(`${origin}/redirect`, write, decode)).rejects.toThrow(
    'Session request failed',
  );
});

test('parse errors never expose raw session diagnostics', async () => {
  await expect(requestWithSession(origin, read, () => null)).rejects.toMatchObject({
    message: 'Session request failed',
  });
});

test('the session deadline and caller cancellation cover response consumption', async () => {
  const controller = new AbortController();
  const started = once(server, 'startedBody');
  const pending = requestWithSession(`${origin}/slow`, { ...read, signal: controller.signal }, () => null);
  await started;
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await expect(
    requestWithSession(`${origin}/slow`, { ...read, timeoutMs: 100 }, () => null),
  ).rejects.toMatchObject({
    name: 'TimeoutError',
  });
});
