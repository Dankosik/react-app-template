import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { signIn, withDispatch } from './dispatch';

const south = '/api/workspaces/south/orders/42';
const north = '/api/workspaces/north/orders/42';
const edit = { title: 'Recheck seal', priority: 'urgent', windows: [] };
const note = 'Call ahead';

async function dispatcher(origin: string, principal: 'alex' | 'blair' = 'alex') {
  const headers = await signIn(origin, principal);
  const write = { ...headers, Origin: origin, 'X-CSRF': '1', 'Content-Type': 'application/json' };
  return {
    get: (path: string) => fetch(origin + path, { headers }),
    put: (body: object, version: string) =>
      fetch(origin + south, {
        method: 'PUT',
        headers: { ...write, 'If-Match': version },
        body: JSON.stringify(body),
      }),
    post: (key: string, text = note, path = south) =>
      fetch(`${origin}${path}/visits`, {
        method: 'POST',
        headers: { ...write, 'Idempotency-Key': key },
        body: JSON.stringify({ note: text }),
      }),
  };
}

async function problem(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get('content-type')).toBe('application/problem+json');
  expect(await response.json()).toMatchObject({ status, code });
}

test('writes require origin, CSRF, a matching session, valid JSON and the operation header', () =>
  withDispatch(async ({ origin, edits, visits }) => {
    const auth = await signIn(origin);
    for (const [method, path, body, header] of [
      ['PUT', south, edit, { 'If-Match': '"1"' }],
      ['POST', `${south}/visits`, { note }, { 'Idempotency-Key': randomUUID() }],
    ] as const) {
      const headers = { ...auth, 'Content-Type': 'application/json', 'X-CSRF': '1', Origin: origin };
      const send = (headers: HeadersInit, data = JSON.stringify(body)) =>
        fetch(origin + path, { method, headers, body: data });
      await problem(await send({ ...headers, ...header, Origin: 'https://other.invalid' }), 403, 'forbidden');
      await problem(await send({ ...headers, ...header, 'X-CSRF': '' }), 403, 'forbidden');
      await problem(await send({ ...headers, ...header, 'X-Principal': 'blair' }), 401, 'unauthenticated');
      await problem(await send(headers), 400, 'invalid_request');
      await problem(await send({ ...headers, ...header }, '{'), 400, 'invalid_request');
      await problem(await send({ ...headers, ...header }, '{}'), 400, 'invalid_request');
    }
    expect(edits).toHaveLength(0);
    expect(visits).toHaveLength(0);
  }));

test('only one writer can consume a version, and window problems address stable IDs', () =>
  withDispatch(async ({ origin, edits }) => {
    const alex = await dispatcher(origin);
    const blair = await dispatcher(origin, 'blair');
    expect((await alex.get(south)).headers.get('etag')).toBe('"1"');
    const windows = [
      { id: 'later', start: '11:00', end: '12:00' },
      { id: 'early', start: '07:00', end: '09:00' },
    ];
    const rejected = await alex.put({ ...edit, windows }, '"1"');
    expect(rejected.status).toBe(422);
    expect(await rejected.json()).toMatchObject({
      code: 'validation',
      issues: [{ field: 'start', row: 'early' }],
    });
    const results = await Promise.all([
      alex.put(edit, '"1"'),
      blair.put({ ...edit, title: 'Replace seal' }, '"1"'),
    ]);
    expect(results.map(response => response.status).sort()).toEqual([200, 412]);
    expect(edits).toHaveLength(1);
    const saved = await alex.get(south);
    expect(saved.headers.get('etag')).toBe('"2"');
    expect(await saved.json()).toEqual(edits[0]);
    const queue = await alex.get('/api/workspaces/south/orders?priority=normal');
    expect(await queue.json()).toEqual({ items: [], total: 0, available: 1 });
    const urgent = await blair.get('/api/workspaces/south/orders?priority=urgent');
    expect(await urgent.json()).toEqual({ items: edits, total: 1, available: 1 });
    expect((await blair.put(edit, '"2"')).status).toBe(200);
    expect(edits.map(order => order.version)).toEqual([2, 3]);
    expect(await (await alex.get(north)).json()).toMatchObject({ version: 1 });
  }));

test.each(['dropBefore', 'dropAfter'] as const)('an interrupted edit needs a fresh read (%s)', fault =>
  withDispatch(async ({ origin, edits, requests, nextReply }) => {
    const alex = await dispatcher(origin);
    nextReply({ method: 'PUT', fault });
    await expect((await alex.put(edit, '"1"')).json()).rejects.toThrow();
    const committed = fault === 'dropAfter' ? 1 : 0;
    expect(await (await alex.get(south)).json()).toMatchObject({ version: 1 + committed });
    expect(edits).toHaveLength(committed);
    expect(requests.filter(request => request === `PUT ${south}`)).toHaveLength(1);
  }),
);

test.each(['dropBefore', 'dropAfter'] as const)('lost replies recover under one key (%s)', fault =>
  withDispatch(async ({ origin, visits, visitKeys, requests, nextReply }) => {
    const alex = await dispatcher(origin);
    const key = randomUUID();
    nextReply({ method: 'POST', fault });
    await expect((await alex.post(key)).json()).rejects.toThrow();
    expect(visits).toHaveLength(fault === 'dropBefore' ? 0 : 1);
    const recovered = await alex.post(key);
    expect(recovered.status).toBe(202);
    expect(await recovered.json()).toEqual({ receipt: visits[0]?.receipt });
    expect(visits).toHaveLength(1);
    expect(visitKeys).toEqual([key, key]);
    expect(requests.filter(request => request === `POST ${south}/visits`)).toHaveLength(2);
    expect((await alex.post(randomUUID())).status).toBe(202);
    expect(visits).toHaveLength(2);
    expect(visits[0]?.receipt).not.toBe(visits[1]?.receipt);
  }),
);

test.each(['complete', 'expire', 'revoke'] as const)('a concurrent duplicate cannot commit (%s)', outcome =>
  withDispatch(async ({ origin, visits, visitKeys, nextReply, expire, revoke }) => {
    const { post } = await dispatcher(origin);
    const key = randomUUID();
    let release!: () => void;
    nextReply({
      beforeAccept: new Promise<void>(resolve => {
        release = resolve;
      }),
    });
    const pending = post(key);
    await expect.poll(() => visitKeys.length).toBe(1);
    await problem(await post(key), 409, 'in_progress');
    await problem(await post(key, 'Different note'), 409, 'mismatch');
    expect(visits).toHaveLength(0);
    if (outcome === 'expire') expire();
    if (outcome === 'revoke') revoke('south', '42');
    release();
    expect((await pending).status).toBe({ complete: 202, expire: 401, revoke: 403 }[outcome]);
    expect(visits).toHaveLength(outcome === 'complete' ? 1 : 0);
  }),
);

test.each(['scheduled', 'declined'] as const)('receipt is private and replay preserves %s', state =>
  withDispatch(async ({ origin, visits, settle, expire, revoke }) => {
    const alex = await dispatcher(origin);
    const blair = await dispatcher(origin, 'blair');
    const key = randomUUID();
    const accepted = await alex.post(key);
    expect(accepted.status).toBe(202);
    const { receipt } = await accepted.json();
    const status = `${south}/visits/${receipt}`;
    const pending = await alex.get(status);
    expect(pending.headers.get('retry-after')).toBe('1');
    expect(await pending.json()).toEqual({ receipt, state: 'pending' });
    await problem(await alex.post(key, 'Changed'), 409, 'mismatch');
    await problem(await alex.post(key, note, north), 409, 'mismatch');
    await problem(await blair.post(key), 409, 'mismatch');
    await problem(await blair.get(status), 404, 'not_found');
    await problem(await alex.get(`${north}/visits/${receipt}`), 404, 'not_found');
    settle(receipt, state);
    expire();
    await problem(await alex.post(key), 401, 'unauthenticated');
    await problem(await alex.get(status), 401, 'unauthenticated');
    const renewed = await dispatcher(origin);
    expect(await (await renewed.post(key)).json()).toEqual({ receipt });
    const current = await renewed.get(status);
    expect(current.headers.has('retry-after')).toBe(false);
    expect(await current.json()).toEqual({ receipt, state });
    revoke('south', '42');
    await problem(await renewed.post(key), 403, 'forbidden');
    await problem(await renewed.get(status), 403, 'forbidden');
    await problem(await renewed.put(edit, '"1"'), 403, 'forbidden');
    expect(visits).toHaveLength(1);
  }),
);

test('expired or unsupported replays cannot start work or erase existing receipts', () =>
  withDispatch(async ({ origin, nextReply, advance, disableReplay, visits }) => {
    const { get, post } = await dispatcher(origin);
    const lost = randomUUID();
    nextReply({ fault: 'dropBefore' });
    await expect((await post(lost)).json()).rejects.toThrow();
    const key = randomUUID();
    const { receipt } = await (await post(key)).json();
    advance(299_999);
    expect(await (await post(key)).json()).toEqual({ receipt });
    advance(1);
    await problem(await post(key), 410, 'expired');
    await problem(await post(lost), 410, 'expired');
    disableReplay();
    await problem(await post(key), 409, 'unsupported');
    await problem(await post(randomUUID()), 409, 'unsupported');
    expect((await get(`${south}/visits/${receipt}`)).status).toBe(200);
    expect(visits).toHaveLength(1);
  }));
