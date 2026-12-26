import { expect, test } from '@playwright/test';

test('a session counts by keyboard without remote data or persistence', async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (
      url.origin !== baseURL ||
      request.method() !== 'GET' ||
      !(url.pathname === '/session' || url.pathname.startsWith('/assets/')) ||
      !['document', 'script', 'stylesheet'].includes(request.resourceType())
    ) {
      requests.push(url.pathname);
    }
  });
  const storage: string[] = [];
  await page.exposeFunction('recordStorageAccess', (key: string) => storage.push(key));
  await page.addInitScript(() => {
    const original = window.localStorage;
    Object.defineProperty(window, 'localStorage', {
      get() {
        Reflect.get(window, 'recordStorageAccess')('localStorage');
        return original;
      },
    });
  });

  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto('/session');
  await expect(page).toHaveTitle('Session counter · Minimal');
  const count = page.getByRole('status', { name: 'Count' });
  const button = page.getByRole('button', { name: 'Add one' });
  await expect(count).toHaveText('0');
  await button.click();
  await expect(count).toHaveText('1');
  await page.reload();
  await expect(page).toHaveURL('/session');
  await expect(count).toHaveText('0');
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(count).toHaveText('1');
  await page.keyboard.press('Space');
  await expect(count).toHaveText('2');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(requests).toEqual([]);
  expect(storage).toEqual([]);
  expect(await page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);
  expect(await page.context().cookies()).toHaveLength(0);
});
