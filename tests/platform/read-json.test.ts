import { once } from 'node:events';
import { expect, test } from 'vitest';
import { z } from 'zod';
import { readJson } from '../../src/platform/read-json';
import { type LoopbackHandler, withLoopback } from './loopback';

const handle: LoopbackHandler = (request, response) => {
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/denied') {
    response.writeHead(403).end('private diagnostic');
  } else if (request.url === '/slow') {
    response.write('{"value":');
  } else {
    response.end(request.url === '/invalid' ? '{"value":"3"}' : '{"value":3,"private":true}');
  }
};

const parse = z.object({ value: z.number() }).parse;

test('only returns the decoded value and refuses malformed data', () =>
  withLoopback(handle, async origin => {
    const options = { signal: new AbortController().signal, timeoutMs: 2000 };
    await expect(readJson(origin, parse, options)).resolves.toStrictEqual({ value: 3 });
    await expect(readJson(`${origin}/invalid`, parse, options)).rejects.toBeInstanceOf(z.ZodError);
    await expect(readJson(`${origin}/denied`, parse, options)).rejects.toMatchObject({
      status: 403,
      message: 'HTTP 403',
    });
  }));

test('caller cancellation interrupts a partial body', () =>
  withLoopback(handle, async (origin, server) => {
    const controller = new AbortController();
    const started = once(server, 'request');
    const pending = readJson(`${origin}/slow`, parse, { signal: controller.signal, timeoutMs: 2000 });
    const [, response] = await started;
    expect(response.headersSent).toBe(true);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  }));

test('the read deadline also bounds body consumption', () =>
  withLoopback(handle, async origin => {
    await expect(
      readJson(`${origin}/slow`, parse, { signal: new AbortController().signal, timeoutMs: 100 }),
    ).rejects.toMatchObject({ name: 'TimeoutError' });
  }));
