import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { south } from './fixture';
import { test } from './releases';

test.use({ trace: 'off' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('one accepted visit survives cutover, deliberate reload, account change and rollback', async ({
  page,
  context,
  browser,
  service,
  releases,
}) => {
  const queue = '/workspaces/south/orders';
  const visits = `/api${south}/visits`;
  const asset = service.origin + releases.queue('A');
  await page.goto(service.origin + south);
  await button(page, 'Sign in as Alex').press('Enter');
  const marker = randomUUID();
  await button(page, 'Edit order').press('Enter');
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  await title.fill(marker);
  await button(page, 'Request visit').press('Enter');
  await expect(page.getByText('Scheduling pending.', { exact: false })).toBeVisible();
  const reference = await page.locator('form code').innerText();
  const visit = service.visits[0];
  if (!visit) throw new Error('Expected an accepted visit');
  const status = `${visits}/${visit.receipt}`;

  // Use a separate HTTP cache for the retained copy. The editor must still need the old file.
  const retained = await browser.newPage();
  try {
    await retained.goto(service.origin + south);
    await button(retained, 'Sign in as Blair').press('Enter');
    await expect(button(retained, 'Open queue')).toBeVisible();
    releases.activate('B');
    const fresh = await context.newPage();
    await fresh.goto(service.origin + queue);
    await expect(fresh.getByRole('heading', { level: 1 })).toHaveText('Pending orders (B)');
    await fresh.close();
    const request = retained.waitForResponse(asset);
    await button(retained, 'Open queue').press('Enter');
    expect((await request).status()).toBe(200);
    await expect(retained.getByRole('heading', { level: 1 })).toHaveText('Pending orders');
  } finally {
    await retained.close();
  }
  expect(await page.evaluate(url => performance.getEntriesByName(url).length, asset)).toBe(0);
  releases.retireQueue('A');
  const missing = page.waitForResponse(asset);
  await button(page, 'Open queue').press('Enter');
  const reload = button(page, 'Discard and reload queue');
  await expect(reload).toBeVisible();
  expect((await missing).status()).toBe(404);
  expect((await title.inputValue()) === marker).toBe(true);
  expect((await page.locator('form code').innerText()) === reference).toBe(true);
  expect(visit.state).toBe('pending');
  await reload.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pending orders (B)');
  await page.getByRole('link', { name: 'Open order 42' }).press('Enter');
  const input = page.getByLabel('Receipt reference');
  await expect(input).toHaveValue('');
  const stored = await page.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage, location.href, history.state]),
  );
  expect([marker, visit.key, visit.receipt].some(value => stored.includes(value))).toBe(false);
  service.settle(visit.receipt, 'scheduled');
  await input.fill(reference);
  await input.press('Enter');
  await expect(page.getByText('Visit scheduled.')).toBeVisible();
  expect(service.decisions.filter(d => d.path === status).at(-1)).toMatchObject({
    principal: 'alex',
    status: 200,
  });

  await button(page, 'Sign out').press('Enter');
  await button(page, 'Sign in as Blair').press('Enter');
  await expect(input).toHaveValue('');
  await expect(page.getByText('Visit scheduled.')).toHaveCount(0);
  await input.fill(reference);
  await input.press('Enter');
  await expect(page.getByRole('alert')).toContainText('this account and order');
  // Even a reference with a substituted account cannot bypass the receiver's ownership check.
  await input.fill(`blair:south:42:${visit.receipt}`);
  await input.press('Enter');
  await expect(page.getByText('Couldn’t check status.', { exact: false })).toBeVisible();
  expect(
    service.decisions.filter(d => d.path === status && d.principal === 'blair').map(d => d.status),
  ).toEqual([404]);

  releases.activate('A');
  const restored = page.waitForResponse(asset);
  await page.goto(service.origin + queue);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pending orders');
  expect((await restored).status()).toBe(200);
  expect(service.requests.filter(r => r.startsWith('POST /api/'))).toEqual([`POST ${visits}`]);
  expect(service.visits).toHaveLength(1);
  expect(service.edits).toHaveLength(0);
});
