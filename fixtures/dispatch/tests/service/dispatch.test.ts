import { expect, test } from 'vitest';
import { withDispatch } from './dispatch';

const collection = '/api/workspaces/south/orders';

test('collection and detail use workspace-local numbers', () =>
  withDispatch(async ({ origin }) => {
    const south = { workspace: 'south', number: '42', title: 'Replace pump seal', location: 'Station 12' };
    const list = await fetch(origin + collection);
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual([south]);
    const detail = await fetch(`${origin}${collection}/42`);
    expect(await detail.json()).toEqual(south);
  }));

test('missing resources and unavailable reads return documented HTTP problems', () =>
  withDispatch(async ({ origin, nextReply }) => {
    for (const path of ['/api', '/api/missing', '/api/workspaces/east/orders', `${collection}/43`]) {
      const missing = await fetch(origin + path, { headers: { Accept: 'text/html' } });
      expect(missing.status).toBe(404);
      expect(missing.headers.get('content-type')).toBe('application/problem+json');
      expect(await missing.json()).toMatchObject({ status: 404, code: 'not_found' });
    }
    nextReply({ fault: 'problem' });
    const problem = await fetch(origin + collection);
    expect(problem.status).toBe(503);
    expect(problem.headers.get('content-type')).toBe('application/problem+json');
    expect(await problem.json()).toMatchObject({ status: 503, code: 'service_unavailable' });
    expect((await fetch(origin + collection)).status).toBe(200);
  }));

test('a failed scenario closes the listener even with a response in progress', async () => {
  let url = '';
  const scenario = withDispatch(async ({ origin, nextReply }) => {
    url = origin + collection;
    nextReply({ waitFor: new Promise(() => {}) });
    const pending = await fetch(url);
    expect(pending.status).toBe(200);
    throw new Error('Scenario interrupted');
  });
  await expect(scenario).rejects.toThrow('Scenario interrupted');
  await expect(fetch(url)).rejects.toThrow();
});
