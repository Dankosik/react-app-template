import { once } from 'node:events';
import { createServer } from 'node:http';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { z } from 'zod';
import { readJson } from '../../src/platform/read-json';

const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/denied') {
    response.writeHead(403).end('private diagnostic');
  } else if (request.url === '/slow') {
    response.write('{"value":');
    server.emit('startedBody');
  } else {
    response.end(request.url === '/invalid' ? '{"value":"3"}' : '{"value":3,"private":true}');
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

const parse = z.object({ value: z.number() }).parse;

test('only returns the decoded value and refuses malformed data', async () => {
  const options = { signal: new AbortController().signal, timeoutMs: 2000 };
  await expect(readJson(origin, parse, options)).resolves.toStrictEqual({ value: 3 });
  await expect(readJson(`${origin}/invalid`, parse, options)).rejects.toBeInstanceOf(z.ZodError);
  await expect(readJson(`${origin}/denied`, parse, options)).rejects.toMatchObject({
    status: 403,
    message: 'HTTP 403',
  });
});

test('caller cancellation interrupts a partial body', async () => {
  const controller = new AbortController();
  const started = once(server, 'startedBody');
  const pending = readJson(`${origin}/slow`, parse, { signal: controller.signal, timeoutMs: 2000 });
  await started;
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});

test('the read deadline also bounds body consumption', async () => {
  await expect(
    readJson(`${origin}/slow`, parse, { signal: new AbortController().signal, timeoutMs: 100 }),
  ).rejects.toMatchObject({ name: 'TimeoutError' });
});
