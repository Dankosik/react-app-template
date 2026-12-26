import { test as base, expect } from '@playwright/test';
import { type Dispatch, withDispatch } from '../service/dispatch';

const test = base.extend<{ service: Dispatch }>({
  service: async ({ baseURL }, use) => {
    await withDispatch(use, baseURL);
  },
});

const north = '/workspaces/north/orders/42';
const south = '/workspaces/south/orders/42';

test('direct link, reload and workspace navigation read the correct order', async ({ page, service }) => {
  const heading = page.getByRole('heading', { level: 1 });
  await page.goto(service.origin + north);
  await expect(heading).toHaveText('Check dock lights');
  await page.reload();
  await expect(heading).toHaveText('Check dock lights');
  await page.getByRole('link', { name: 'South' }).press('Enter');
  await expect(page).toHaveURL(service.origin + south);
  await expect(heading).toHaveText('Replace pump seal');
  await expect(page.getByText('Location · Station 12')).toBeVisible();
  await page.goBack();
  await expect(heading).toHaveText('Check dock lights');
  expect(service.requests).toEqual([`GET /api${north}`, `GET /api${north}`, `GET /api${south}`]);
});

test('invalid route parameters never select an API path', async ({ page, service }) => {
  await page.goto(`${service.origin}/workspaces/north/orders/42x`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Couldn’t open this link');
  await expect(page.getByRole('link', { name: 'Open North work order 42' })).toBeVisible();
  expect(service.requests).toEqual([]);
});

test('missing API operations stay outside HTML navigation', async ({ page, service }) => {
  const response = await page.goto(`${service.origin}/api/missing`);
  expect(response?.status()).toBe(404);
  expect(response?.headers()['content-type']).toBe('application/problem+json');
});

for (const fault of ['invalid', 'problem'] as const) {
  test(`recover from an HTTP ${fault === 'invalid' ? '200 with invalid data' : '503 problem'} by keyboard`, async ({
    page,
    service,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    let release!: () => void;
    const waitFor = new Promise<void>(resolve => {
      release = resolve;
    });
    service.nextReply(fault === 'invalid' ? { fault, waitFor } : { fault });
    const response = page.waitForResponse(`${service.origin}/api${north}`);
    await page.goto(service.origin + north);
    expect((await response).status()).toBe(fault === 'invalid' ? 200 : 503);
    if (fault === 'invalid') {
      await expect(page.getByRole('status')).toHaveText('Loading work order 42…');
    }
    release();
    await expect(page.getByRole('alert')).toHaveText('Couldn’t load the work order.');
    expect(service.requests).toEqual([`GET /api${north}`]);
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeInViewport();
    await retry.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check dock lights');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(service.requests).toEqual([`GET /api${north}`, `GET /api${north}`]);
  });
}
