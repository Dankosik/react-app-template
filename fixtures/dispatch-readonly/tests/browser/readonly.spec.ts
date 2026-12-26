import { expect } from '@playwright/test';
import { expectDispatch } from './build';
import { north, test } from './fixture';

test.use({ trace: 'off' });

test('ordinary queue ships without advanced views and pages by keyboard', async ({ page, service }) => {
  const requests: string[] = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  const url = '/workspaces/north/orders';
  await page.goto(`${service.origin}${url}?view=virtual&sort=desc`);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  const rows = page.getByRole('listitem');
  await expect(rows).toHaveCount(25);
  await expect(rows.first()).toContainText('Open order 1002');
  await page.getByRole('button', { name: 'Next page' }).press('Enter');
  await expect(rows.first()).toContainText('Open order 1077');
  await expect(page.getByLabel('View')).toHaveCount(0);
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText('Tab through orders', { exact: false })).toHaveCount(0);
  expect(requests.filter(path => path.startsWith('/api/'))).toEqual([`/api${url}`, `/api${url}`]);
  expect(requests.some(path => /virtual|table/.test(path))).toBe(false);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test('a simple draft survives refresh without remote commands or retries', async ({ page, service }) => {
  expectDispatch({ edit: false, visits: false, recovery: false, table: false, virtual: false });
  await page.goto(service.origin + north);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  const note = page.getByLabel('Draft note');
  await note.fill('Keep local');
  service.nextReply({ path: `/api${north}`, fault: 'problem' });
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('alert')).toHaveText('Couldn’t refresh the work order.');
  await expect(note).toHaveValue('Keep local');
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Refresh' })).toBeEnabled();
  await expect(page.getByRole('heading')).toHaveText('Check dock lights');
  await expect(note).toHaveValue('Keep local');
  expect(service.requests.filter(path => path.includes('/api/')).sort()).toEqual([
    ...Array(3).fill('GET /api/workspaces/north/orders'),
    ...Array(3).fill(`GET /api${north}`),
  ]);
  expect(
    await page.evaluate(async () => [
      localStorage.length,
      sessionStorage.length,
      (await indexedDB.databases()).length,
      (await caches.keys()).length,
    ]),
  ).toEqual([0, 0, 0, 0]);
});
