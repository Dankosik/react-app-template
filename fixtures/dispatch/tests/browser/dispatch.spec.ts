import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { hold, north, south, test } from './fixture';

test.use({ trace: 'off' });

async function enter(page: Page, url: string) {
  await page.goto(url);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
}

test('public landing works with no session or service requests', async ({ page, service }) => {
  const modules = readFileSync(join(import.meta.dirname, '../../.checks/modules.txt'), 'utf8');
  for (const name of ['openapi-fetch', 'browser-session.ts', 'read-api.ts', 'session-events.ts']) {
    expect(modules).toContain(name);
  }
  await page.goto(service.origin);
  await expect(page.getByRole('heading', { name: 'Dispatch' })).toBeVisible();
  expect(service.requests).toEqual([]);
});

test('lookup failure is recoverable in place and cannot redirect to an external return target', async ({
  page,
  service,
}) => {
  const gate = hold();
  service.nextReply({ path: '/auth/session', fault: 'problem', waitFor: gate.pending });
  const url = `${service.origin + north}?returnTo=https://example.invalid/`;
  await page.goto(url);
  await expect(page.getByRole('status')).toHaveText('Checking session…');
  gate.release();
  await expect(page.getByRole('alert')).toContainText('Couldn’t check your session');
  expect(service.requests).toEqual(['GET /auth/session']);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading')).toHaveText('Sign in');
  await page.getByRole('button', { name: 'Sign in as Alex' }).click();
  await expect(page.getByRole('heading')).toHaveText('Check dock lights');
  expect(new URL(page.url()).origin + new URL(page.url()).pathname).toBe(service.origin + north);
});

test('only a confirmed logout ends the opaque service session', async ({
  page,
  context,
  service,
  request,
}) => {
  const observed: string[] = [];
  page.on('console', message => observed.push(message.text()));
  page.on('pageerror', error => observed.push(error.message));
  page.on('request', request => observed.push(request.url(), request.postData() ?? ''));
  await enter(page, service.origin + north);
  await expect(page.getByRole('heading')).toHaveText('Check dock lights');
  const [cookie] = await context.cookies(service.origin);
  if (!cookie) throw new Error('Expected a session cookie');
  const { secure, httpOnly, sameSite, path } = cookie;
  expect({ secure, httpOnly, sameSite, path }).toEqual({
    secure: true,
    httpOnly: true,
    sameSite: 'Strict',
    path: '/',
  });
  const exposed = await page.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage, document.cookie, history.state]),
  );
  expect(await page.evaluate(() => document.cookie.length)).toBe(0);
  service.nextReply({ path: '/auth/logout', fault: 'problem' });
  const logout = page.getByRole('button', { name: 'Sign out' });
  await logout.click();
  await expect(page.getByRole('alert')).toHaveText('Couldn’t confirm sign-out.');
  await expect(page.getByRole('heading')).toHaveText('Check dock lights');
  const gate = hold();
  service.nextReply({ path: '/auth/session', waitFor: gate.pending });
  const lookup = page.waitForResponse(`${service.origin}/auth/session`);
  const start = service.requests.length;
  await logout.click();
  expect((await lookup).status()).toBe(401);
  await expect(page.getByRole('status')).toHaveText('Checking session…');
  expect(service.requests.slice(start)).toEqual(['POST /auth/logout', 'GET /auth/session']);
  gate.release();
  await expect(page.getByRole('heading')).toHaveText('Sign in');
  expect((await context.cookies(service.origin)).length).toBe(0);
  expect([exposed, ...observed].some(value => value.includes(cookie.value))).toBe(false);
  for (const token of ['', `${cookie.name}=${cookie.value}`]) {
    const reply = await request.get(`${service.origin}/api${north}`, {
      headers: { Cookie: token, 'X-Principal': 'alex' },
    });
    expect(reply.status()).toBe(401);
  }
});

test('direct link, reload and workspace navigation read the correct order', async ({ page, service }) => {
  const heading = page.getByRole('heading', { level: 1 });
  await enter(page, service.origin + north);
  await expect(heading).toHaveText('Check dock lights');
  await page.reload();
  await expect(heading).toHaveText('Check dock lights');
  await page.getByRole('link', { name: 'South' }).press('Enter');
  await expect(page).toHaveURL(service.origin + south);
  await expect(heading).toHaveText('Replace pump seal');
  await expect(page.getByText('Location · Station 12')).toBeVisible();
  await page.goBack();
  await expect(heading).toHaveText('Check dock lights');
  await expect(page.getByText('Orders in workspace · 1')).toBeVisible();
  expect(service.requests.filter(path => path.endsWith('/42'))).toEqual(
    [north, north, south, north].map(path => `GET /api${path}`),
  );
  expect(service.requests.filter(path => path.endsWith('/orders'))).toHaveLength(4);
});

test('invalid route parameters never select an API path', async ({ page, service }) => {
  await page.goto(`${service.origin}/workspaces/north/orders/42x`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Couldn’t open this link');
  await expect(page.getByRole('link', { name: 'Open North work order 42' })).toBeVisible();
  expect(service.requests).toEqual([]);
});

test('missing API operations stay outside HTML navigation', async ({ page, service }) => {
  const response = await page.goto(`${service.origin}/api/missing`);
  expect(response?.status()).toBe(404);
  expect(response?.headers()['content-type']).toBe('application/problem+json');
});

for (const fault of ['invalid', 'problem'] as const) {
  test(`recover from an HTTP ${fault === 'invalid' ? '200 with invalid data' : '503 problem'} by keyboard`, async ({
    page,
    service,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const { release, pending: waitFor } = hold();
    service.nextReply({ path: `/api${north}`, fault, waitFor });
    const response = page.waitForResponse(`${service.origin}/api${north}`);
    await enter(page, service.origin + north);
    expect((await response).status()).toBe(fault === 'invalid' ? 200 : 503);
    if (fault === 'invalid') {
      await expect(page.getByRole('status')).toHaveText('Loading work order 42…');
    }
    release();
    await expect(page.getByRole('alert')).toHaveText('Couldn’t load the work order.');
    expect(service.requests.filter(path => path.endsWith(north))).toHaveLength(1);
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeInViewport();
    await retry.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check dock lights');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(service.requests.filter(path => path.endsWith(north))).toHaveLength(2);
  });
}
