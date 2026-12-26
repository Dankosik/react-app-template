import { expect } from '@playwright/test';
import { expectActions } from './build';
import { north, test } from './fixture';

test.use({ trace: 'off' });

test('a simple draft survives refresh without remote commands or retries', async ({ page, service }) => {
  expectActions({ edit: false, visits: false });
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
