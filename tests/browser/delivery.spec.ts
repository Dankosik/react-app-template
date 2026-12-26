import { expect, test } from '@playwright/test';

test('document fallback keeps asset and server routes separate', { tag: '@trace-safe' }, async ({
  request,
}) => {
  const headers = { Accept: 'text/html' };
  const home = await request.get('/', { headers });
  expect(home.status()).toBe(200);
  expect(home.headers()['cache-control']).toBe('no-cache');
  expect(home.headers()['x-robots-tag']).toContain('noindex');
  const deep = await request.get('/projects/42', { headers });
  expect(deep.status()).toBe(200);
  expect(await deep.text()).toEqual(await home.text());
  for (const path of ['/assets/stale.js', '/api', '/api/v1/orders', '/auth/session']) {
    const response = await request.get(path, { headers });
    expect(response.status(), path).toBe(404);
    expect(response.headers()['cache-control'] ?? '').not.toContain('immutable');
  }
  expect((await request.get('/missing.json')).status()).toBe(404);
  expect((await request.post('/no-write', { headers })).status()).not.toBe(200);
});

test('the bundled script is immutable', { tag: '@trace-safe' }, async ({ page }) => {
  const script = page.waitForResponse(r => r.request().resourceType() === 'script');
  await page.goto('/');
  expect((await script).headers()['cache-control']).toContain('immutable');
});
