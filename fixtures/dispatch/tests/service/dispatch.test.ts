import { expect, test } from 'vitest';
import { signIn, withDispatch } from './dispatch';

const collection = '/api/workspaces/south/orders';
const north = '/api/workspaces/north/orders';

test('collection and detail use workspace-local numbers', () =>
  withDispatch(async ({ origin }) => {
    const south = {
      workspace: 'south',
      number: '42',
      title: 'Replace pump seal',
      location: 'Station 12',
      version: 1,
      priority: 'normal',
      windows: [{ id: 'first', start: '09:00', end: '10:00' }],
    };
    const headers = await signIn(origin);
    const list = await fetch(origin + collection, { headers });
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ items: [south], total: 1, available: 1 });
    const detail = await fetch(`${origin}${collection}/42`, { headers });
    expect(await detail.json()).toEqual(south);
  }));

test('filters and orders the entire authorized queue before slicing each page', () =>
  withDispatch(async ({ origin, revoke }) => {
    const headers = await signIn(origin);
    async function read(query = '') {
      const response = await fetch(origin + north + query, { headers });
      expect(response.status).toBe(200);
      return response.json();
    }

    const numbers = Array.from({ length: 1000 }, (_, index) => ({ number: String(index + 1000) }));
    const all = [{ number: '42' }, ...numbers];
    expect(await read()).toMatchObject({ items: all.slice(0, 25), total: 1001, available: 1001 });
    for (const page of [1, 2, 3]) {
      expect(await read(`?size=500&page=${page}`)).toMatchObject({
        items: all.slice((page - 1) * 500, page * 500),
        total: 1001,
        available: 1001,
      });
    }

    const urgent = numbers.filter(row => Number(row.number) % 3 === 0);
    const normal = all.filter(row => !urgent.includes(row));
    for (const [sort, expected] of [
      ['asc', [...normal, ...urgent]],
      ['desc', [...urgent, ...normal]],
    ] as const) {
      for (const page of [1, 2]) {
        expect(await read(`?sort=${sort}&page=${page}&size=500`)).toMatchObject({
          items: expected.slice((page - 1) * 500, page * 500),
          total: 1001,
        });
      }
    }
    const filtered = '?prefix=10&priority=urgent&sort=desc';
    const last = urgent.slice(25, 33);
    expect(await read(`${filtered}&page=2`)).toMatchObject({ items: last, total: 33, available: 1001 });
    expect(await read(`${filtered}&page=3`)).toEqual({ items: [], total: 33, available: 1001 });
    revoke('north', '1002');
    expect(await read(`${filtered}&page=2`)).toMatchObject({
      items: last.slice(1),
      total: 32,
      available: 1000,
    });
    expect(await read('?prefix=9')).toEqual({ items: [], total: 0, available: 1000 });
  }));

test('malformed, duplicate and unsupported queue parameters are rejected', () =>
  withDispatch(async ({ origin }) => {
    const headers = await signIn(origin);
    for (const query of [
      'page=0',
      'page=1.5',
      'page=01',
      'page=9007199254740992',
      'page=1&page=2',
      'size=10',
      'sort=title',
      'priority=all',
      'prefix=0',
      'prefix=1234567890',
      'prefix=42x',
      'prefix=',
      'unknown=1',
    ]) {
      const response = await fetch(`${origin}${north}?${query}`, { headers });
      expect(response.status, query).toBe(400);
      expect(await response.json()).toMatchObject({ status: 400, code: 'invalid_request' });
    }
  }));

test('missing resources and unavailable reads return documented HTTP problems', () =>
  withDispatch(async ({ origin, nextReply }) => {
    const headers = await signIn(origin);
    for (const path of [
      '/api',
      '/api/missing',
      '/auth/missing',
      '/api/workspaces/east/orders',
      `${collection}/43`,
    ]) {
      const missing = await fetch(origin + path, { headers: { ...headers, Accept: 'text/html' } });
      expect(missing.status).toBe(404);
      expect(missing.headers.get('content-type')).toBe('application/problem+json');
      expect(await missing.json()).toMatchObject({ status: 404, code: 'not_found' });
    }
    nextReply({ fault: 'problem' });
    const problem = await fetch(origin + collection, { headers });
    expect(problem.status).toBe(503);
    expect(problem.headers.get('content-type')).toBe('application/problem+json');
    expect(await problem.json()).toMatchObject({ status: 503, code: 'service_unavailable' });
    expect((await fetch(origin + collection, { headers })).status).toBe(200);
  }));

test('a session is required independently of the principal header and a revoked session cannot be reused', () =>
  withDispatch(async ({ origin }) => {
    const paths = ['/auth/session', collection, `${collection}/42`];
    for (const path of paths) {
      const response = await fetch(origin + path, { headers: { 'X-Principal': 'alex' } });
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ status: 401, code: 'unauthenticated' });
    }

    const headers = await signIn(origin);
    const session = await fetch(`${origin}/auth/session`, { headers });
    expect(session.headers.get('cache-control')).toBe('no-store');
    expect(await session.json()).toStrictEqual({ principal: 'alex' });
    const logout = await fetch(`${origin}/auth/logout`, {
      method: 'POST',
      headers: { ...headers, Origin: origin, 'X-CSRF': '1' },
    });
    expect(logout.status).toBe(204);
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
    for (const path of paths) expect((await fetch(origin + path, { headers })).status).toBe(401);
  }));

test('cross-origin or unmarked requests cannot replace or revoke the session', () =>
  withDispatch(async ({ origin }) => {
    const headers = await signIn(origin);
    for (const path of ['/auth/login', '/auth/logout']) {
      const attempts: HeadersInit[] = [
        { 'X-CSRF': '1' },
        { Origin: 'https://other.invalid', 'X-CSRF': '1' },
        { Origin: origin },
        { Origin: origin, 'X-CSRF': '1', 'Sec-Fetch-Site': 'cross-site' },
      ];
      for (const attempt of attempts) {
        const denied = await fetch(origin + path, { method: 'POST', headers: { ...headers, ...attempt } });
        expect(denied.status).toBe(403);
        expect(denied.headers.has('set-cookie')).toBe(false);
      }
    }
    const stale = await fetch(`${origin}/auth/logout`, {
      method: 'POST',
      headers: { ...headers, Origin: origin, 'X-CSRF': '1', 'X-Principal': 'blair' },
    });
    expect(stale.status).toBe(401);
    expect(await (await fetch(`${origin}/auth/session`, { headers })).json()).toEqual({ principal: 'alex' });
  }));

test('the cookie selects the account and denial applies to collections and details', () =>
  withDispatch(async ({ origin, revoke, decisions }) => {
    const headers = await signIn(origin, 'blair');
    for (const path of [north, `${north}/42`]) {
      const denied = await fetch(origin + path, { headers });
      expect(denied.status).toBe(403);
      expect(await denied.json()).toMatchObject({ status: 403, code: 'forbidden' });
      const spoof = await fetch(origin + path, { headers: { ...headers, 'X-Principal': 'alex' } });
      expect(spoof.status).toBe(401);
      expect(decisions.at(-1)).toEqual({ path, principal: 'blair', status: 401 });
    }
    expect((await fetch(`${origin}${collection}/42`, { headers })).status).toBe(200);
    revoke('south', '42');
    expect((await fetch(`${origin}${collection}/42`, { headers })).status).toBe(403);
    expect(await (await fetch(origin + collection, { headers })).json()).toStrictEqual({
      items: [],
      total: 0,
      available: 0,
    });
    expect((await fetch(`${origin}/auth/session`, { headers })).status).toBe(200);
  }));

test('a failed scenario closes the listener even with a response in progress', async () => {
  let url = '';
  const scenario = withDispatch(async ({ origin, nextReply }) => {
    url = origin + collection;
    nextReply({ waitFor: new Promise(() => {}) });
    const pending = await fetch(url, { headers: await signIn(origin) });
    expect(pending.status).toBe(200);
    throw new Error('Scenario interrupted');
  });
  await expect(scenario).rejects.toThrow('Scenario interrupted');
  await expect(fetch(url)).rejects.toThrow();
});
