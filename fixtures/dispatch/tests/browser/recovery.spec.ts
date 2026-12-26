import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import type { Dispatch } from '../service/dispatch';
import { deliverLate, hold, north, south, test } from './fixture';

test.use({ trace: 'off' });

// Compare only the expected values. Locator failure snapshots can include the entire editor.
async function expectHeading(page: Page, title: string) {
  await expect.poll(() => page.getByRole('heading', { level: 1 }).allTextContents()).toEqual([title]);
}

async function editAsAlex(page: Page, url: string, note: string = randomUUID()) {
  await page.goto(url);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  const draft = page.getByLabel('Draft note', { exact: true });
  await draft.fill(note);
  expect((await draft.inputValue()) === note).toBe(true);
  return draft;
}

async function expectWithdrawn(page: Page, title: 'Sign in' | 'Access denied') {
  await expectHeading(page, title);
  expect(await page.getByLabel('Draft note').count()).toBe(0);
  expect(await page.locator('body').textContent()).not.toMatch(
    /Check dock lights|Pier 6|Replace pump seal|Station 12|Orders in workspace/,
  );
}

async function expectInMemoryOnly(page: Page, note: string) {
  const exposed = await page.evaluate(async marker => {
    const stored = [localStorage, sessionStorage, document.cookie, location.href, history.state];
    return (
      JSON.stringify(stored).includes(marker) ||
      (await indexedDB.databases()).length > 0 ||
      (await caches.keys()).length > 0
    );
  }, note);
  expect(exposed).toBe(false);
}

async function expireDuringRefresh(page: Page, service: Dispatch) {
  const gate = hold();
  const paths = ['/api/workspaces/north/orders', `/api${north}`];
  for (const path of paths) service.nextReply({ path, beforeRead: gate.pending });
  const start = service.requests.length;
  await page.getByRole('button', { name: 'Refresh' }).press('Enter');
  await expect
    .poll(() => service.requests.slice(start))
    .toEqual(expect.arrayContaining(paths.map(p => `GET ${p}`)));
  service.expire();
  gate.release();
  await expectWithdrawn(page, 'Sign in');
  expect(
    service.decisions
      .filter(d => d.status === 401)
      .map(d => d.path)
      .sort(),
  ).toEqual(paths);
}

test('two expired reads lead to one sign-in and restore the draft only after authorization', async ({
  page,
  service,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const note = randomUUID();
  const leaks: string[] = [];
  page.on('console', message => {
    if (message.text().includes(note)) leaks.push('console');
  });
  page.on('pageerror', error => {
    if (error.message.includes(note)) leaks.push('page error');
  });
  page.on('request', request => {
    if (request.url().includes(note) || request.postData()?.includes(note)) leaks.push('request');
  });
  const draft = await editAsAlex(page, service.origin + north, note);
  await expectInMemoryOnly(page, note);
  await expireDuringRefresh(page, service);
  await expectInMemoryOnly(page, note);
  const gate = hold();
  service.nextReply({ path: `/api${north}`, waitFor: gate.pending });
  const read = page.waitForResponse(`${service.origin}/api${north}`);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  expect((await read).status()).toBe(200);
  expect(await draft.count()).toBe(0);
  gate.release();
  await expectHeading(page, 'Check dock lights');
  expect((await draft.inputValue()) === note).toBe(true);
  expect(service.requests.filter(r => r === 'POST /auth/login')).toHaveLength(2);
  await expectInMemoryOnly(page, note);
  expect(leaks).toEqual([]);
});

test('Blair cannot resume North after expiry or inherit the draft in South', async ({ page, service }) => {
  const draft = await editAsAlex(page, service.origin + north);
  await expireDuringRefresh(page, service);
  await page.getByRole('button', { name: 'Sign in as Blair' }).click();
  await expectWithdrawn(page, 'Access denied');
  expect(service.decisions).toContainEqual({ path: `/api${north}`, principal: 'blair', status: 403 });
  await page.getByRole('link', { name: 'South' }).click();
  await expectHeading(page, 'Replace pump seal');
  expect((await draft.inputValue()) === '').toBe(true);
});

test('switching accounts after expiry discards the draft even when both can read South', async ({
  page,
  service,
}) => {
  const draft = await editAsAlex(page, service.origin + south);
  service.expire();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expectWithdrawn(page, 'Sign in');
  await page.getByRole('button', { name: 'Sign in as Blair' }).click();
  await expectHeading(page, 'Replace pump seal');
  expect(service.decisions).toContainEqual({ path: `/api${south}`, principal: 'blair', status: 200 });
  expect((await draft.inputValue()) === '').toBe(true);
});

test('revoking one order on refresh withdraws it and allows recovery without login', async ({
  page,
  service,
}) => {
  const draft = await editAsAlex(page, service.origin + north);
  service.revoke('north', '42');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expectWithdrawn(page, 'Access denied');
  expect(service.decisions).toContainEqual({ path: `/api${north}`, principal: 'alex', status: 403 });
  await page.getByRole('link', { name: 'South' }).press('Enter');
  await expectHeading(page, 'Replace pump seal');
  expect((await draft.inputValue()) === '').toBe(true);
  expect(service.requests.filter(r => r === 'POST /auth/login')).toHaveLength(1);
});

for (const outcome of ['cancelled', 'delivered']) {
  test(`a late 401 for Alex cannot sign Blair out when ${outcome}`, async ({ page, service }) => {
    if (outcome === 'delivered') await deliverLate(page, south);
    const draft = await editAsAlex(page, service.origin + south);
    const gate = hold();
    const path = `/api${south}`;
    service.nextReply({ path, fault: 'unauthenticated', waitFor: gate.pending });
    const oldRead = page.waitForResponse(service.origin + path);
    await page.getByRole('button', { name: 'Refresh' }).click();
    const response = await oldRead;
    expect(response.status()).toBe(401);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Sign in as Blair' }).click();
    expect((await draft.inputValue()) === '').toBe(true);
    if (outcome === 'cancelled') await expect.poll(() => response.request().failure() !== null).toBe(true);
    gate.release();
    if (outcome === 'delivered')
      expect(await response.json()).toMatchObject({ status: 401, code: 'unauthenticated' });
    service.rename('south', '42', 'Inspect pump bearings');
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expectHeading(page, 'Inspect pump bearings');
    expect(service.decisions.filter(d => d.path === path).at(-1)).toEqual({
      path,
      principal: 'blair',
      status: 200,
    });
  });
}

test('sign-out in another tab blocks the resumed order and Back', async ({ page, context, service }) => {
  const draft = await editAsAlex(page, service.origin + north);
  await page.getByRole('link', { name: 'South' }).click();
  await expectHeading(page, 'Replace pump seal');
  expect((await draft.inputValue()) === '').toBe(true);
  await draft.fill(randomUUID());
  const other = await context.newPage();
  await other.goto(service.origin + south);
  await other.getByRole('button', { name: 'Sign out' }).click();
  await expectWithdrawn(other, 'Sign in');
  await expectWithdrawn(page, 'Sign in');
  await page.bringToFront();
  // Headless Chromium keeps both tabs visible. Exercise the visible-tab event explicitly.
  const resumed = page.waitForResponse(`${service.origin}/auth/session`);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect((await resumed).status()).toBe(401);
  await expectWithdrawn(page, 'Sign in');
  await page.goBack();
  await expect(page).toHaveURL(service.origin + north);
  await expectWithdrawn(page, 'Sign in');
  await page.getByRole('button', { name: 'Sign in as Blair' }).click();
  await expectWithdrawn(page, 'Access denied');
});
