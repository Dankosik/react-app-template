import { expect, type Page } from '@playwright/test';
import type { Dispatch } from '../service/dispatch';
import { deliverLate, hold, north, south, test } from './fixture';

test.use({ trace: 'off' });

const queue = '/workspaces/north/orders';
const events = '/api/workspaces/north/events';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const attempts = (service: Dispatch) => service.requests.filter(r => r === `GET ${events}`).length;

async function enter(page: Page, url: string) {
  await page.goto(url);
  await button(page, 'Sign in as Alex').press('Enter');
  await expect(button(page, 'Refresh')).toBeEnabled();
}

async function watch(page: Page, name = 'Watch orders') {
  await button(page, name).press('Enter');
  await expect(page.getByText('Watching for order changes.')).toBeVisible();
  await expect(button(page, 'Refresh')).toBeEnabled();
}

test('a second operator changes the queue and a later notice preserves an edit and its precondition', async ({
  page,
  service,
  browser,
}) => {
  await enter(page, service.origin + queue);
  await watch(page);
  const other = await browser.newPage();
  try {
    await enter(other, service.origin + north);
    await button(other, 'Edit order').click();
    await other.getByLabel('Title').fill('Inspect lamps');
    await button(other, 'Save changes').press('Enter');
    await expect(other.getByText('Order saved.')).toBeVisible();
    await expect(page.getByText('Inspect lamps')).toBeVisible();
  } finally {
    await other.close();
  }
  await page.getByRole('link', { name: 'Open order 42', exact: true }).press('Enter');
  await expect.poll(service.stream.active).toEqual([]);
  await watch(page);
  await button(page, 'Edit order').click();
  const title = page.getByLabel('Title');
  await title.fill('Draft proposal');
  service.rename('north', '42', 'New plan');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('New plan');
  const reads = () => service.requests.filter(r => r === `GET /api${north}`).length;
  const before = reads();
  service.stream.replay('north', 2);
  service.stream.replay('north', 1);
  service.rename('north', '42', 'Final plan');
  await expect(heading).toHaveText('Final plan');
  expect(reads()).toBe(before + 1);
  await expect(title).toBeFocused();
  await expect(title).toHaveValue('Draft proposal');
  const save = page.waitForResponse(response => response.request().method() === 'PUT');
  await button(page, 'Save changes').press('Enter');
  expect((await save).status()).toBe(412);
  await expect(page.getByText('Final plan · normal')).toBeVisible();
  await expect(title).toHaveValue('Draft proposal');
  expect(service.edits).toHaveLength(1);
});

test('a notice overtakes an old first response after a queue filter change', async ({ page, service }) => {
  await deliverLate(page, queue);
  await enter(page, service.origin + queue);
  await watch(page);
  const gate = hold();
  service.nextReply({ path: `/api${queue}`, waitFor: gate.pending });
  const old = page.waitForResponse(response => new URL(response.url()).searchParams.get('prefix') === '42');
  const prefix = page.getByLabel('Order number prefix');
  await prefix.fill('42');
  await prefix.press('Enter');
  const response = await old;
  await expect(page.getByText('Loading queue…')).toBeVisible();
  service.rename('north', '42', 'Changed during loading');
  await expect(page.getByText('Changed during loading')).toBeVisible();
  gate.release();
  expect(await response.json()).toMatchObject({ items: [{ title: 'Check dock lights' }] });
  await expect(page.getByText('Changed during loading')).toBeVisible();
  await expect(prefix).toBeFocused();
  expect(attempts(service)).toBe(1);
});

test('reconnect takes a fresh snapshot after a gap and a failed reconnect offers keyboard recovery', async ({
  page,
  service,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await enter(page, service.origin + queue);
  await watch(page);
  service.stream.disconnect();
  await expect(page.getByText('Orders may be out of date. Reconnecting…')).toBeVisible();
  expect(service.stream.active()).toEqual([]);
  service.rename('north', '42', 'Missed during interruption');
  await expect(page.getByText('Missed during interruption')).toBeVisible();
  expect(attempts(service)).toBe(2);
  service.stream.disconnect();
  await expect(button(page, 'Reconnect')).toBeVisible();
  expect(attempts(service)).toBe(2);
  await watch(page, 'Reconnect');
  await button(page, 'Stop watching').press('Enter');
  await expect.poll(service.stream.active).toEqual([]);
  await watch(page);
  service.stream.available = false;
  service.stream.disconnect();
  await expect(page.getByText('Order updates stopped. Orders may be out of date.')).toBeVisible();
  expect(attempts(service)).toBe(5);
  await expect(button(page, 'Reconnect')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  service.rename('north', '42', 'Recovered manually');
  service.stream.available = true;
  await watch(page, 'Reconnect');
  await expect(page.getByText('Recovered manually')).toBeVisible();
  expect(attempts(service)).toBe(6);
});

test('workspace change cancels a scheduled reconnect and logout closes the remaining subscription', async ({
  page,
  service,
}) => {
  await enter(page, service.origin + north);
  await watch(page);
  service.stream.disconnect();
  await expect(page.getByText('Orders may be out of date. Reconnecting…')).toBeVisible();
  await page.getByRole('link', { name: 'South' }).press('Enter');
  await watch(page);
  expect(service.stream.active()).toEqual(['south']);
  service.rename('north', '42', 'North only');
  service.rename('south', '42', 'New South');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New South');
  // Wait through one real browser retry interval using the new stream as a control.
  service.stream.disconnect();
  await expect(page.getByText('Orders may be out of date. Reconnecting…')).toBeVisible();
  await expect.poll(service.stream.active).toEqual(['south']);
  expect(attempts(service)).toBe(1);
  await button(page, 'Sign out').click();
  await expect.poll(service.stream.active).toEqual([]);
  await expect(page.getByRole('heading')).toHaveText('Sign in');
});

test('order revocation and expiry withdraw protected data and release the stream', async ({
  page,
  service,
}) => {
  await enter(page, service.origin + north);
  await watch(page);
  service.revoke('north', '42');
  await expect(page.getByRole('heading')).toHaveText('Access denied');
  await expect.poll(service.stream.active).toEqual([]);
  await page.getByRole('link', { name: 'South' }).click();
  await expect(page).toHaveURL(service.origin + south);
  await watch(page);
  service.expire();
  await expect(page.getByRole('heading')).toHaveText('Sign in');
  await expect.poll(service.stream.active).toEqual([]);
  await button(page, 'Sign in as Blair').click();
  await expect(page.getByRole('heading')).toHaveText('Replace pump seal');
  const status = await page.evaluate(async path => (await fetch(path)).status, events);
  expect(status).toBe(403);
});
