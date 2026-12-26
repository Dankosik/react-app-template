import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { hold, north, test } from './fixture';

test.use({ trace: 'off' });

const queue = '/workspaces/north/orders';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const checkbox = (page: Page, number: number) =>
  page.getByRole('checkbox', { name: `Select order ${number}`, exact: true });

async function open(page: Page, origin: string) {
  await page.goto(`${origin}${queue}?view=table`);
  await button(page, 'Sign in as Alex').press('Enter');
  await expect(page.getByRole('table', { name: 'Work orders' })).toBeVisible();
}

test('keyboard sorting follows the service across pages and clears back to numeric order', async ({
  page,
  service,
}) => {
  await open(page, service.origin);
  const sort = button(page, 'Sort by priority');
  const header = page.getByRole('columnheader', { name: 'Sort by priority' });
  const links = page.getByRole('table').getByRole('link');
  await expect(header).toHaveAttribute('aria-sort', 'none');
  await checkbox(page, 42).press('Space');
  await sort.press('Enter');
  await expect(header).toHaveAttribute('aria-sort', 'ascending');
  await expect(sort).toBeFocused();
  await expect(checkbox(page, 42)).not.toBeChecked();
  await expect(links.last()).toHaveText('Open order 1034');

  for (const first of [1002, 1077]) {
    const response = page.waitForResponse(reply => new URL(reply.url()).pathname === `/api${queue}`);
    if (first === 1002) await page.keyboard.press('Space');
    else await button(page, 'Next page').press('Enter');
    const { items }: { items: { number: string }[] } = await (await response).json();
    const numbers = Array.from({ length: 25 }, (_, index) => String(first + index * 3));
    expect(items.map(order => order.number)).toEqual(numbers);
    await expect(header).toHaveAttribute('aria-sort', 'descending');
    await expect(links).toHaveText(numbers.map(number => `Open order ${number}`));
  }
  await sort.press('Enter');
  await expect(header).toHaveAttribute('aria-sort', 'none');
  await expect(sort).toBeFocused();
  await expect(links).toHaveText([
    'Open order 42',
    ...Array.from({ length: 24 }, (_, index) => `Open order ${1000 + index}`),
  ]);
  expect(new URL(page.url()).searchParams.has('sort')).toBe(false);
});

test('selection belongs to one page, submitted filter and workspace', async ({ page, service }) => {
  await open(page, service.origin);
  const order = checkbox(page, 42);
  const count = page.getByRole('status').filter({ hasText: 'selected on this page' });
  await order.press('Space');
  await expect(count).toHaveText('1 selected on this page');
  await button(page, 'Next page').press('Enter');
  await expect(checkbox(page, 1024)).not.toBeChecked();
  await expect(count).toHaveText('0 selected on this page');
  await button(page, 'Previous page').press('Enter');
  await expect(order).not.toBeChecked();
  await order.press('Space');
  await page.getByLabel('Order number prefix').fill('4');
  await expect(order).toBeChecked();
  await button(page, 'Apply filters').press('Enter');
  await expect(page.getByRole('table').getByRole('checkbox')).toHaveCount(1);
  await expect(order).not.toBeChecked();
  await order.press('Space');
  await page.getByRole('link', { name: 'South' }).press('Enter');
  await expect(page.getByRole('table')).toContainText('Replace pump seal');
  await expect(order).not.toBeChecked();
  await order.press('Space');
  await page.getByText('Review selected orders').press('Enter');
  await expect(page.getByRole('list', { name: 'Selected orders' })).toHaveText('south / 42');
});

test('a refresh removes only departed orders from review and recovers lost row focus', async ({
  page,
  service,
}) => {
  await open(page, service.origin);
  await checkbox(page, 1000).press('Space');
  await checkbox(page, 42).press('Space');
  const summary = page.getByText('Review selected orders');
  const review = page.getByRole('list', { name: 'Selected orders' }).getByRole('listitem');
  await summary.press('Enter');
  await expect(summary).toBeFocused();
  await expect(review).toHaveText(['north / 42', 'north / 1000']);
  const gate = hold();
  service.revoke('north', '42');
  service.nextReply({ path: `/api${queue}`, waitFor: gate.pending });
  await button(page, 'Refresh').press('Enter');
  await checkbox(page, 42).press('Tab');
  await expect(page.getByRole('link', { name: 'Open order 42' })).toBeFocused();
  gate.release();
  await expect(checkbox(page, 42)).toHaveCount(0);
  await expect(review).toHaveText(['north / 1000']);
  await expect(checkbox(page, 1000)).toBeChecked();
  await expect(button(page, 'Sort by priority')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(checkbox(page, 1000)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(review).toHaveCount(0);
});

test('a later refresh may restore a row without restoring its old selection', async ({
  page,
  service,
  browser,
}) => {
  await page.goto(`${service.origin}${queue}?view=table&sort=asc`);
  await button(page, 'Sign in as Alex').click();
  const first = checkbox(page, 42);
  await first.check();
  const peer = await browser.newPage();
  try {
    await peer.goto(service.origin + north);
    await button(peer, 'Sign in as Alex').click();
    for (const priority of ['urgent', 'normal']) {
      await button(peer, 'Edit order').click();
      await peer.getByLabel('Priority').selectOption(priority);
      await button(peer, 'Save changes').click();
      await expect(peer.getByText('Order saved.')).toBeVisible();
      await button(page, 'Refresh').click();
      await expect(first).toHaveCount(priority === 'urgent' ? 0 : 1);
    }
    await expect(first).not.toBeChecked();
  } finally {
    await peer.close();
  }
});

test('narrow keyboard journey reaches the last action and returns to that order', async ({
  page,
  service,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, service.origin);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await button(page, 'Sort by priority').press('Tab');
  await expect(checkbox(page, 42)).toBeFocused();
  for (let step = 1; step < 50; step++) await page.keyboard.press('Tab');
  const last = page.getByRole('link', { name: 'Open order 1023' });
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Draft note')).toBeVisible();
  await page.goBack();
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
});
