import { expect, test } from '@playwright/test';

const documentHeaders = { Accept: 'text/html' };

function expectResponsePolicy(headers: Record<string, string>) {
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-content-type-options']).toBe('nosniff');
  const directives = headers['content-security-policy']
    ?.split(';')
    .map(value => value.trim().toLowerCase().split(/\s+/));
  const required = {
    'default-src': "'none'",
    'script-src': "'self'",
    'connect-src': "'self'",
    'base-uri': "'none'",
    'frame-ancestors': "'none'",
    'form-action': "'self'",
  };
  for (const [name, source] of Object.entries(required)) {
    const directive = directives?.find(([key]) => key === name);
    expect(directive, `CSP ${name}`).toEqual([name, source]);
  }
}

test('direct navigation serves the same revalidated shell on deep links', { tag: '@trace-safe' }, async ({
  request,
}) => {
  const home = await request.get('/', { headers: documentHeaders });
  expect(home.status()).toBe(200);
  expectResponsePolicy(home.headers());
  expect(home.headers()['cache-control']).toBe('no-cache');
  expect(home.headers()['x-robots-tag']).toContain('noindex');
  const deep = await request.get('/projects/42', { headers: documentHeaders });
  expect(deep.status()).toBe(200);
  expectResponsePolicy(deep.headers());
  expect(deep.headers()['cache-control']).toBe('no-cache');
  expect(await deep.text()).toEqual(await home.text());
});

test('reserved API and auth routes return 404 with no-store', { tag: '@trace-safe' }, async ({ request }) => {
  for (const path of ['/api', '/api/v1/orders', '/auth', '/auth/session']) {
    const response = await request.get(path, { headers: documentHeaders });
    expect(response.status(), path).toBe(404);
    expect(response.headers()['cache-control'], path).toBe('no-store');
  }
});

test('missing assets and non-document requests never receive the shell', { tag: '@trace-safe' }, async ({
  request,
}) => {
  const stale = await request.get('/assets/stale.js', { headers: documentHeaders });
  expect(stale.status()).toBe(404);
  expect(stale.headers()['cache-control'] ?? '').not.toContain('immutable');
  expect((await request.get('/missing.json')).status()).toBe(404);
  const post = await request.post('/no-write', { headers: documentHeaders });
  expect(post.status()).toBeGreaterThanOrEqual(400);
});

test('the bundled script is immutable', { tag: '@trace-safe' }, async ({ page }) => {
  const script = page.waitForResponse(r => r.request().resourceType() === 'script');
  await page.goto('/');
  const response = await script;
  expect(response.status()).toBe(200);
  expectResponsePolicy(response.headers());
  expect(response.headers()['cache-control']).toContain('immutable');
});
