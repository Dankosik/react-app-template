import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { hold, test } from './fixture';

test.use({ trace: 'off', viewport: { width: 1280, height: 720 } });

const queue = '/workspaces/north/orders';
const order = (page: Page, number: number) =>
  page.getByRole('link', { name: `Open order ${number}`, exact: true });

async function enter(page: Page, origin: string, search: string) {
  await page.goto(`${origin}${queue}?${search}`);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  await expect(order(page, 42)).toBeVisible();
}

test('ordinary page mounts all 500 orders and Tab reaches its final action', async ({ page, service }) => {
  await enter(page, service.origin, 'size=500');
  await expect(page.getByRole('listitem')).toHaveCount(500);
  const last = order(page, 1498);
  await expect(last).toBeAttached();
  await expect(last).not.toBeInViewport();
  await order(page, 1497).press('Tab');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Draft note')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`${queue}/1498`);
});

test('a fast scroll keeps the focused link and its Tab order, a new filter starts at the top', async ({
  page,
  service,
}) => {
  await enter(page, service.origin, 'view=virtual');
  const first = order(page, 42);
  await first.focus();
  const viewport = page.locator('.queue-virtual');
  await viewport.scrollIntoViewIfNeeded();
  await viewport.evaluate(element => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(order(page, 1498)).toBeInViewport();
  await expect(first).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(order(page, 1000)).toBeFocused();
  await expect(order(page, 1000)).toBeInViewport();
  await page.keyboard.press('End');
  await expect(order(page, 1498)).toBeFocused();
  await page.getByLabel('Order number prefix').fill('11');
  await page.getByRole('button', { name: 'Apply filters' }).press('Enter');
  await expect(order(page, 1100)).toBeVisible();
  await expect(viewport).toHaveJSProperty('scrollTop', 0);
  await expect(order(page, 1498)).toHaveCount(0);
});

test('Tab visits every order on the page once in service order', async ({ page, service }) => {
  await enter(page, service.origin, 'view=virtual');
  await order(page, 42).focus();
  const traversal = await page.getByRole('list', { name: 'Orders on this page' }).evaluateHandle(list => {
    const visited = { ids: [] as string[], peak: list.childElementCount };
    list.addEventListener('focusin', () => {
      visited.ids.push(document.activeElement?.id ?? '');
      visited.peak = Math.max(visited.peak, list.childElementCount);
    });
    return visited;
  });
  for (let index = 1; index < 500; index++) await page.keyboard.press('Tab');
  const { ids, peak } = await traversal.jsonValue();
  expect(ids).toEqual(Array.from({ length: 499 }, (_, i) => `order-${1000 + i}`));
  // Even with the neighbors pinned, fewer rows mount here than in a default 25-order page.
  expect(peak).toBeLessThan(25);
  await expect(order(page, 1498)).toBeFocused();
  await expect(order(page, 1498)).toBeInViewport();
});

test('keyboard reaches unmounted orders and Back finds the same order after a position change', async ({
  page,
  service,
}) => {
  await enter(page, service.origin, 'view=virtual');
  const rows = page.getByRole('listitem');
  const last = order(page, 1498);
  await expect(last).toHaveCount(0);
  await order(page, 42).press('End');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await expect(rows.last()).toHaveAttribute('aria-posinset', '500');
  await expect(rows.last()).toHaveAttribute('aria-setsize', '500');

  await page.setViewportSize({ width: 320, height: 640 });
  await expect(last).toBeInViewport();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Shift+Tab');
  await expect(order(page, 1497)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Draft note')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`${queue}/1498`);
  service.revoke('north', '42');
  await page.goBack();
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await expect(rows.filter({ has: last })).toHaveAttribute('aria-posinset', '499');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.keyboard.press('Home');
  await expect(order(page, 1000)).toBeFocused();
  await expect(order(page, 1000)).toBeInViewport();
});

test('a delayed failed next page can be retried and workspace navigation clears the position', async ({
  page,
  service,
}) => {
  await enter(page, service.origin, 'view=virtual');
  const gate = hold();
  service.nextReply({ path: `/api${queue}`, waitFor: gate.pending, fault: 'problem' });
  const response = page.waitForResponse(reply => new URL(reply.url()).pathname === `/api${queue}`);
  await page.getByRole('button', { name: 'Next page' }).press('Enter');
  expect((await response).status()).toBe(503);
  await expect(page.getByText('Loading queue…')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  gate.release();
  await expect(page.getByRole('alert')).toHaveText('Couldn’t load the queue.');
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(order(page, 1499)).toBeVisible();
  await order(page, 1499).press('End');
  await expect(order(page, 1998)).toBeFocused();
  await page.getByRole('link', { name: 'South', exact: true }).press('Enter');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('listitem')).toContainText('Replace pump seal');
  await expect(order(page, 42)).toBeVisible();
});
