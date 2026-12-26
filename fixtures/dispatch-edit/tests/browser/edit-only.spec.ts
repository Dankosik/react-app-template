import { expect } from '@playwright/test';
import { expectDispatch } from './build';
import { north, test } from './fixture';

test('a shared long list falls back to the paged list and keeps the filters', async ({ page, service }) => {
  await page.goto(`${service.origin}/workspaces/north/orders?view=virtual&prefix=10&page=2`);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  const view = page.getByRole('combobox', { name: 'View' });
  const rows = page.getByRole('listitem');
  await expect(view).toHaveValue('');
  await expect(rows).toHaveCount(25);
  await expect(rows.first()).toContainText('Open order 1025');
  await view.selectOption('table');
  await expect(page.getByRole('table')).toContainText('Open order 1000');
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ view: 'table', prefix: '10' });
  await page.goBack();
  await expect(rows.first()).toContainText('Open order 1025');
  await page.reload();
  await expect(rows.first()).toContainText('Open order 1025');
});

test('a confirmed edit and subsequent read need no receipt tracking', async ({ page, service }) => {
  expectDispatch({ edit: true, visits: false, recovery: false, table: true, virtual: false });
  await page.goto(service.origin + north);
  await page.getByRole('button', { name: 'Sign in as Alex' }).click();
  await page.getByRole('button', { name: 'Edit order' }).click();
  await expect(page.getByRole('button', { name: 'Open queue' })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Title' }).fill('Inspect lamps');
  await page.getByRole('button', { name: 'Save changes' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspect lamps');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspect lamps');
  expect(service.requests.filter(path => path.startsWith('PUT '))).toEqual([`PUT /api${north}`]);
  expect(service.requests.filter(path => path.includes('/visits'))).toEqual([]);
  await page.goto(`${service.origin}/workspaces/north/orders?view=table&prefix=42`);
  await expect(page.getByRole('table')).toContainText('Inspect lamps');
  await expect(page.getByRole('option', { name: 'Long list' })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Select order 42' }).press('Space');
  await page.getByText('Review selected orders').press('Enter');
  await expect(page.getByRole('list', { name: 'Selected orders' })).toHaveText('north / 42');
});
