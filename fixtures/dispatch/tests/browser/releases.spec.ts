import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { north } from './fixture';
import { builds, test } from './releases';

test.use({ trace: 'off' });

const headers = { Accept: 'text/html' };
const heading = { A: 'Pending orders', B: 'Pending orders (B)' };

for (const [before, after] of [
  ['A', 'B'],
  ['B', 'A'],
] as const) {
  test(`uncached queues survive the document switch from ${before} to ${after}`, async ({
    page,
    context,
    releases,
    service,
  }) => {
    if (before === 'B') releases.activate('B');
    const url = service.origin + north;
    const queues: string[] = [];
    context.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/assets/queue-') && path.endsWith('.js')) queues.push(path);
    });
    const first = await page.goto(url);
    expect(await first?.text()).toBe(readFileSync(join(builds[before], 'index.html'), 'utf8'));
    expect(first?.headers()['cache-control']).toBe('no-cache');
    await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'Check dock lights' })).toBeVisible();
    releases.activate(after);
    const fresh = await context.newPage();
    const second = await fresh.goto(url);
    expect(await second?.text()).toBe(readFileSync(join(builds[after], 'index.html'), 'utf8'));
    await expect(fresh.getByRole('heading', { name: 'Check dock lights' })).toBeVisible();
    expect(queues).toEqual([]);
    const expected = [releases.queue(before), releases.queue(after)];
    expect(expected[0]).not.toBe(expected[1]);
    const script = (version: keyof typeof builds) =>
      readFileSync(join(builds[version], releases.queue(version)));
    expect(script(before).equals(script(after))).toBe(false);
    for (const [tab, version] of [
      [page, before],
      [fresh, after],
    ] as const) {
      await tab.getByRole('link', { name: 'Dispatch' }).press('Enter');
      const chunk = tab.waitForResponse(service.origin + releases.queue(version));
      await tab.getByRole('link', { name: 'Open North queue' }).press('Enter');
      const response = await chunk;
      expect(response.status()).toBe(200);
      expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
      expect((await response.body()).equals(script(version))).toBe(true);
      await expect(tab.getByRole('heading', { level: 1 })).toHaveText(heading[version]);
      const filter = tab.getByLabel('Order number prefix');
      await filter.fill('42');
      await filter.press('Enter');
      await expect(tab.getByRole('link', { name: /^Open order / })).toHaveText(['Open order 42']);
    }
    expect(queues).toEqual(expected);
  });
}

test('interrupted preparation leaves A usable and rollback restores a retired chunk', async ({
  releases,
  service,
  request,
}) => {
  const url = service.origin + north;
  const a = await request.get(url, { headers });
  const etag = a.headers().etag;
  if (!etag) throw new Error('Missing document validator');
  const conditional = { headers: { ...headers, 'If-None-Match': etag } };
  const partial = join(releases.site, releases.queue('B'));
  writeFileSync(partial, 'incomplete upload', { flag: 'wx' });
  expect(() => releases.activate('B')).toThrow('Immutable asset collision');
  expect((await request.get(url, conditional)).status()).toBe(304);
  expect(await (await request.get(url, { headers })).text()).toBe(await a.text());
  await expect(await request.get(service.origin + releases.queue('A'))).toBeOK();
  unlinkSync(partial);
  releases.prepare('B');
  await expect(await request.get(service.origin + releases.queue('B'))).toBeOK();
  expect((await request.get(url, conditional)).status()).toBe(304);
  releases.activate('B');
  const b = await request.get(url, conditional);
  expect(b.status()).toBe(200);
  expect(await b.text()).toBe(readFileSync(join(builds.B, 'index.html'), 'utf8'));
  for (const path of ['/api', '/api/missing', '/auth', '/auth/missing']) {
    const miss = await request.get(service.origin + path, { headers });
    expect(miss.status()).toBe(404);
    expect(miss.headers()['content-type']).toBe('application/problem+json');
    expect(miss.headers()['cache-control']).toBe('no-store');
  }
  releases.retireQueue('A');
  const missing = await request.get(service.origin + releases.queue('A'), { headers });
  expect(missing.status()).toBe(404);
  expect(missing.headers()['cache-control'] ?? '').not.toContain('immutable');
  await expect(await request.get(service.origin + releases.queue('B'))).toBeOK();
  releases.activate('A');
  await expect(await request.get(service.origin + releases.queue('A'))).toBeOK();
  expect(await (await request.get(url, { headers })).text()).toBe(await a.text());
});
