import { once } from 'node:events';
import { createServer } from 'node:http';
import createClient from 'openapi-fetch';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { z } from 'zod';
import { readApi } from '../src/platform/read-api';
import type { paths } from '../src/product/dispatch';
import { listOrders, orderFailure, readOrder } from '../src/product/orders';
import { withDispatch } from './service/dispatch';

const signal = new AbortController().signal;
const status = z.object({ status: z.literal('ok') });

test('a public typed request needs no session or workspace', () =>
  withDispatch(async ({ origin, requests }) => {
    const client = createClient<paths>({ baseUrl: origin, credentials: 'omit' });
    const result = await readApi(signal => client.GET('/api/status', { signal }), status.parse, {
      signal,
      timeoutMs: 2000,
    });
    expect(result).toEqual({ status: 'ok' });
    expect(requests).toEqual(['GET /api/status']);
  }));

// An independent HTTP peer can deliberately violate the service contract.
const server = createServer();
const path = { workspace: 'south', number: '42' };
const windowRow = { id: 'first', start: '09:00', end: '10:00' };
const south = {
  ...path,
  title: 'Replace pump seal',
  location: 'Station 12',
  version: 1,
  priority: 'normal',
  windows: [windowRow],
};
let baseUrl: string;
beforeAll(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP');
  baseUrl = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  server.close();
  server.closeAllConnections();
  await once(server, 'close');
});

test('sends scoped GETs, strips private fields and distinguishes an empty collection', async () => {
  const received: string[] = [];
  const options = { signal, principal: 'blair', baseUrl } as const;
  for (const body of [{ ...south, detail: 'private' }, []]) {
    server.once('request', (request, response) => {
      received.push(`${request.method} ${request.url} ${request.headers['x-principal']}`);
      response.setHeader('Content-Type', 'application/json; charset=utf-8').end(JSON.stringify(body));
    });
    if (Array.isArray(body)) {
      await expect(listOrders({ workspace: 'south' }, options)).resolves.toStrictEqual([]);
    } else {
      await expect(readOrder(path, options)).resolves.toStrictEqual(south);
    }
  }
  expect(received).toEqual([
    'GET /api/workspaces/south/orders/42 blair',
    'GET /api/workspaces/south/orders blair',
  ]);
});

const json = 'application/json';
const problem = 'application/problem+json';
function fault(status: number, code: string) {
  return JSON.stringify({ status, code, title: 'private', detail: 'private' });
}

test.each([
  [200, json, '{"private":', 'unexpected'],
  [200, 'text/html', '<html>private</html>', 'unexpected'],
  [200, 'text/html', JSON.stringify(south), 'unexpected'],
  [201, json, JSON.stringify(south), 'unexpected'],
  [200, json, JSON.stringify({ ...south, number: '43' }), 'unexpected'],
  [200, json, JSON.stringify({ ...south, workspace: 'north' }), 'unexpected'],
  [200, json, JSON.stringify({ ...south, location: null }), 'unexpected'],
  [200, json, JSON.stringify({ ...south, version: 0 }), 'unexpected'],
  [200, json, JSON.stringify({ ...south, priority: 'other' }), 'unexpected'],
  [200, json, JSON.stringify({ ...south, windows: [windowRow, windowRow] }), 'unexpected'],
  [200, json, JSON.stringify({ ...south, windows: [{ ...windowRow, start: '10:00' }] }), 'unexpected'],
  [200, json, JSON.stringify({ ...south, windows: [{ ...windowRow, end: '25:00' }] }), 'unexpected'],
  [401, problem, fault(401, 'unauthenticated'), 'unauthenticated'],
  [403, problem, fault(403, 'forbidden'), 'forbidden'],
  [404, problem, fault(404, 'not_found'), 'not_found'],
  [503, problem, fault(503, 'service_unavailable'), 'service_unavailable'],
  [401, problem, fault(403, 'forbidden'), 'unexpected'],
  [403, problem, fault(403, 'unauthenticated'), 'unexpected'],
  [503, problem, fault(503, 'private'), 'unexpected'],
  [401, json, fault(401, 'unauthenticated'), 'unexpected'],
] as const)('handles HTTP %i with %s and body %s', async (httpStatus, media, body, expected) => {
  server.once('request', (_, response) => {
    response.writeHead(httpStatus, { 'Content-Type': media }).end(body);
  });
  const failure = await readOrder(path, { signal, principal: 'blair', baseUrl }).catch(
    (error: unknown) => error,
  );
  if (!(failure instanceof Error)) throw new Error('Expected the read to reject with an Error');
  expect(orderFailure(failure)).toBe(expected);
  expect(failure.message).toBe(expected);
  expect(JSON.stringify(failure)).not.toContain('private');
  expect(failure.cause).toBeUndefined();
});

test('a dropped connection is a transport failure', async () => {
  server.once('request', (_, response) => response.destroy());
  await expect(readOrder(path, { signal, principal: 'blair', baseUrl })).rejects.toMatchObject({
    kind: 'transport',
  });
});

test.each(['cancelled', 'timeout'] as const)('%s during response consumption', async kind => {
  const client = createClient<paths>({ baseUrl });
  const controller = new AbortController();
  const started = once(server, 'startedBody');
  server.once('request', (_, response) => {
    response.writeHead(200, { 'Content-Type': json });
    response.write('{"status":');
    server.emit('startedBody');
  });
  const pending = readApi(signal => client.GET('/api/status', { signal }), status.parse, {
    signal: controller.signal,
    timeoutMs: kind === 'timeout' ? 200 : 2000,
  });
  await started;
  if (kind === 'cancelled') controller.abort('private');
  await expect(pending).rejects.toMatchObject({ kind, message: kind });
});
