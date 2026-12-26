import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { deliverLate, hold, test } from './fixture';

test.use({ trace: 'off' });

const queue = '/workspaces/north/orders';
const path = `/api${queue}`;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const rows = (page: Page) => page.getByRole('link', { name: /^Open order / });
const status = (page: Page) => page.locator('#queue-results');

async function enter(page: Page, url: string) {
  await page.goto(url);
  await button(page, 'Sign in as Alex').press('Enter');
}

test('authorized shared page, reload, detail, history and confirmed edit all read the right scope', async ({
  page,
  service,
  context,
}) => {
  const url = `${service.origin + queue}?prefix=10&sort=desc&page=2`;
  const requests: Record<string, string>[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === path) requests.push(Object.fromEntries(url.searchParams));
  });
  const expected = { prefix: '10', sort: 'desc', page: '2', size: '25' };
  const numbers = [
    1077, 1080, 1083, 1086, 1089, 1092, 1095, 1098, 1000, 1001, 1003, 1004, 1006, 1007, 1009, 1010, 1012,
    1013, 1015, 1016, 1018, 1019, 1021, 1022, 1024,
  ];
  const titles = numbers.map(n => `Open order ${n}`);
  await enter(page, url);
  await expect(rows(page)).toHaveText(titles);
  await expect(status(page)).toHaveText('100 matching orders · Page 2 of 4');
  const second = await context.newPage();
  await second.goto(url);
  await expect(rows(second)).toHaveText(titles);
  await second.close();
  await page.reload();
  await expect(rows(page)).toHaveText(titles);
  expect(requests).toEqual([expected, expected]);
  const link = rows(page).first();
  const check = hold();
  service.nextReply({ path: '/auth/session', waitFor: check.pending });
  await link.press('Enter');
  await expect(page.getByText('Checking session…')).toBeVisible();
  expect(requests).toEqual([expected, expected]);
  check.release();
  await expect(page).toHaveURL(`${service.origin + queue}/1077`);
  await expect(button(page, 'Edit order')).toBeVisible();
  expect(requests).toEqual([expected, expected, {}]);
  await page.goBack();
  await expect(rows(page)).toHaveText(titles);
  await expect(link).toBeFocused();
  expect(requests).toEqual([expected, expected, {}, expected]);
  await page.goForward();
  await button(page, 'Edit order').press('Enter');
  await page.getByLabel('Priority').selectOption('normal');
  await button(page, 'Save changes').press('Enter');
  await expect(page.getByText('Order saved.')).toBeVisible();
  await expect(button(page, 'Refresh')).toBeEnabled();
  await page.goBack();
  await expect(rows(page)).toHaveText([...titles.slice(1), 'Open order 1025']);
  await expect(status(page)).toBeFocused();
  expect(requests).toEqual([expected, expected, {}, expected, {}, {}, expected]);
  expect(service.edits).toMatchObject([{ number: '1077', priority: 'normal' }]);
});

test('last visible row leaves a filtered page and recovery replaces that history entry', async ({
  page,
  service,
}) => {
  // Keep exactly 26 urgent orders with prefix 10.
  for (let n = 1002; n <= 1020; n += 3) service.revoke('north', String(n));
  const url = `${service.origin + queue}?prefix=10&priority=urgent&sort=desc&page=2`;
  await enter(page, url);
  await expect(status(page)).toHaveText('26 matching orders · Page 2 of 2');
  await expect(rows(page)).toHaveText(['Open order 1098']);
  await rows(page).press('Enter');
  await button(page, 'Edit order').press('Enter');
  await page.getByLabel('Priority').selectOption('normal');
  await button(page, 'Save changes').press('Enter');
  await expect(page.getByText('Order saved.')).toBeVisible();
  await page.goBack();
  await expect(status(page)).toHaveText('Page 2 is no longer available. 25 matching orders.');
  await expect(button(page, 'Go to page 1')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(status(page)).toHaveText('25 matching orders · Page 1 of 1');
  await expect(status(page)).toBeFocused();
  await expect(rows(page)).toHaveCount(25);
  await expect(page.getByText('Open order 1098')).toHaveCount(0);
  await page.goForward();
  await expect(button(page, 'Edit order')).toBeVisible();
  await page.goBack();
  await expect(status(page)).toHaveText('25 matching orders · Page 1 of 1');
});

test('editing the only matching order leaves a focused empty result and usable filters', async ({
  page,
  service,
}) => {
  await enter(page, `${service.origin}${queue}?prefix=42&priority=normal&view=table`);
  await expect(status(page)).toHaveText('1 matching order · Page 1 of 1');
  await page.getByRole('checkbox', { name: 'Select order 42' }).press('Space');
  await rows(page).press('Enter');
  await button(page, 'Edit order').press('Enter');
  await page.getByLabel('Priority').selectOption('urgent');
  await button(page, 'Save changes').press('Enter');
  await expect(page.getByText('Order saved.')).toBeVisible();
  await page.goBack();
  await expect(status(page)).toHaveText('No matching orders.');
  await expect(status(page)).toBeFocused();
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Priority', exact: true }).selectOption('urgent');
  await button(page, 'Apply filters').press('Enter');
  await expect(rows(page)).toHaveText(['Open order 42']);
  await expect(page.getByRole('checkbox', { name: 'Select order 42' })).not.toBeChecked();
  expect(service.edits).toHaveLength(1);
});

test('changing the presentation keeps filters and sort while dropping page and selection', async ({
  page,
  service,
}) => {
  await enter(page, `${service.origin}${queue}?prefix=10&sort=desc&page=2`);
  const view = page.getByRole('combobox', { name: 'View' });
  await expect(rows(page).first()).toHaveText('Open order 1077');
  await view.selectOption('table');
  await expect(status(page)).toHaveText('100 matching orders · Page 1 of 4');
  await page.getByRole('checkbox', { name: 'Select order 1002' }).check();
  await view.selectOption('virtual');
  await expect(status(page)).toHaveText('100 matching orders · Page 1 of 1');
  await expect(page.getByRole('list', { name: 'Orders on this page' })).toBeVisible();
  await expect(rows(page).first()).toHaveText('Open order 1002');
  await view.selectOption('');
  await expect(rows(page)).toHaveCount(25);
  await expect(rows(page).first()).toHaveText('Open order 1002');
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ prefix: '10', sort: 'desc' });
  await page.goBack();
  await expect(page.getByRole('list', { name: 'Orders on this page' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('checkbox', { name: 'Select order 1002' })).not.toBeChecked();
});

test('sign-out withdraws rows before a successful old response finishes', async ({ page, service }) => {
  await deliverLate(page, queue);
  await enter(page, service.origin + queue);
  await expect(rows(page)).toHaveCount(25);
  const gate = hold();
  service.nextReply({ path, waitFor: gate.pending });
  const response = page.waitForResponse(r => new URL(r.url()).pathname === path);
  await button(page, 'Refresh').press('Enter');
  const old = await response;
  await button(page, 'Sign out').press('Enter');
  await expect(page.getByRole('heading')).toHaveText('Sign in');
  await expect(rows(page)).toHaveCount(0);
  gate.release();
  expect(await old.json()).toMatchObject({ total: 1001 });
  await button(page, 'Sign in as Blair').press('Enter');
  await expect(page.getByRole('heading')).toHaveText('Access denied');
  await expect(rows(page)).toHaveCount(0);
});

test('only submitted filters enter history, late bytes cannot replace rows, focus or typing', async ({
  page,
  service,
}) => {
  await deliverLate(page, queue);
  await enter(page, `${service.origin + queue}?page=2&panel=info#tools`);
  await expect(rows(page)).toHaveCount(25);
  const input = page.getByLabel('Order number prefix');
  await input.fill('10');
  expect(service.requests.filter(r => r.endsWith('/orders'))).toHaveLength(1);
  const gate = hold();
  service.nextReply({ path, waitFor: gate.pending });
  const first = page.waitForResponse(r => new URL(r.url()).searchParams.get('prefix') === '10');
  await input.press('Enter');
  const late = await first;
  await input.fill('42');
  await input.press('Enter');
  await expect(rows(page)).toHaveText(['Open order 42']);
  await expect(input).toBeFocused();
  await input.press('1');
  gate.release();
  expect(await late.json()).toMatchObject({ total: 100 });
  await expect(rows(page)).toHaveText(['Open order 42']);
  await expect(input).toBeFocused();
  await input.press('2');
  await expect(input).toHaveValue('4212');
  const url = new URL(page.url());
  expect(Object.fromEntries(url.searchParams)).toEqual({ panel: 'info', prefix: '42' });
  expect(url.hash).toBe('#tools');
  await page.goBack();
  await expect(input).toHaveValue('10');
  await expect(status(page)).toHaveText('100 matching orders · Page 1 of 4');
  await page.goForward();
  await expect(input).toHaveValue('42');
  await expect(rows(page)).toHaveText(['Open order 42']);
});

test('invalid input, out-of-range, no match and no available orders have usable recovery', async ({
  page,
  service,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await enter(
    page,
    `${service.origin + queue}?page=-2&prefix=private&size=0&sort=invalid&priority=other&view=unknown`,
  );
  await expect(status(page)).toHaveText('1,001 matching orders · Page 1 of 41');
  await expect(rows(page).first()).toHaveText('Open order 42');
  const input = page.getByLabel('Order number prefix');
  await input.fill('private');
  await input.press('Enter');
  expect(await input.evaluate(node => (node as HTMLInputElement).validity.valid)).toBe(false);
  await input.fill('99');
  await input.press('Enter');
  await expect(status(page)).toHaveText('No matching orders.');
  await expect(rows(page)).toHaveCount(0);
  await page.goto(`${service.origin + queue}?page=999`);
  await expect(button(page, 'Go to page 41')).toBeVisible();
  await button(page, 'Go to page 41').press('Enter');
  await expect(rows(page)).toHaveText(['Open order 1999']);
  expect(service.requests.filter(r => r.endsWith('/orders'))).toHaveLength(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  service.revoke('south', '42');
  await page.getByRole('link', { name: 'South' }).press('Enter');
  await expect(status(page)).toHaveText('No orders in this workspace.');
});

test('initial failure, refresh failure and access loss during refresh', async ({ page, service }) => {
  service.nextReply({ path, fault: 'problem' });
  await enter(page, service.origin + queue);
  await expect(page.getByRole('alert')).toHaveText('Couldn’t load the queue.');
  await expect(rows(page)).toHaveCount(0);
  await button(page, 'Try again').press('Enter');
  await expect(rows(page)).toHaveCount(25);
  service.nextReply({ path, fault: 'problem' });
  await button(page, 'Refresh').press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Couldn’t refresh the queue.');
  await expect(rows(page)).toHaveCount(25);
  const gate = hold();
  service.nextReply({ path, beforeRead: gate.pending });
  await button(page, 'Try again').press('Enter');
  await expect.poll(() => service.requests.filter(r => r.endsWith('/orders'))).toHaveLength(4);
  service.expire();
  gate.release();
  await expect(page.getByRole('heading')).toHaveText('Sign in');
  await expect(rows(page)).toHaveCount(0);
  await button(page, 'Sign in as Blair').press('Enter');
  await expect(page.getByRole('heading')).toHaveText('Access denied');
  expect(service.decisions.at(-1)).toEqual({ path, principal: 'blair', status: 403 });
});
