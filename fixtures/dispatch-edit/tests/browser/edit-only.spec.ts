import { expect } from '@playwright/test';
import { expectActions } from './build';
import { north, test } from './fixture';

test.use({ trace: 'off' });

test('a confirmed edit and subsequent read need no receipt tracking', async ({ page, service }) => {
  expectActions({ edit: true, visits: false });
  await page.goto(service.origin + north);
  await page.getByRole('button', { name: 'Sign in as Alex' }).click();
  await page.getByRole('button', { name: 'Edit order' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Inspect lamps');
  await page.getByRole('button', { name: 'Save changes' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspect lamps');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspect lamps');
  expect(service.requests.filter(path => path.startsWith('PUT '))).toEqual([`PUT /api${north}`]);
  expect(service.requests.filter(path => path.includes('/visits'))).toEqual([]);
});
