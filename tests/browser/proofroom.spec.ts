import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { expectStaticBuild } from '../platform/static-build';

test('the print review build omits API and session code', expectStaticBuild);

test('reviewing a print updates the filter, persists on reload and exports the decision', async ({
  page,
  baseURL,
}) => {
  const unexpected: string[] = [];
  page.on('request', request => {
    const { origin, pathname } = new URL(request.url());
    if (
      origin !== baseURL ||
      request.method() !== 'GET' ||
      !(pathname === '/' || pathname.startsWith('/assets/'))
    ) {
      unexpected.push(pathname);
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^Pending/ }).click();
  await expect(page).toHaveURL(/status=pending/);
  await page.getByRole('button', { name: 'List view' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('listitem')).toHaveCount(4);
  await page.getByRole('button', { name: /Solar Drift/ }).click();
  const editor = page.getByRole('dialog', { name: 'Solar Drift' });
  await editor.getByRole('radio', { name: 'Approved' }).check();
  await editor.getByRole('textbox').fill('Ready for print');
  await editor.getByRole('button', { name: 'Save review' }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('heading', { name: 'Print review' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Review next' })).toBeFocused();
  await page.reload();
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: /^Approved/ }).click();
  const solar = page.getByRole('button', { name: /Solar Drift/ });
  await solar.click();
  await expect(editor.getByRole('textbox')).toHaveValue('Ready for print');
  await page.keyboard.press('Escape');
  await expect(solar).toBeFocused();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const stream = await (await file).createReadStream();
  let payload = '';
  for await (const chunk of stream) payload += chunk;
  const reviews = JSON.parse(payload);
  expect(reviews).toHaveLength(8);
  expect(reviews).toContainEqual({
    id: '01',
    title: 'Solar Drift',
    status: 'approved',
    note: 'Ready for print',
  });
  expect(unexpected).toEqual([]);
  expect(await page.context().cookies()).toHaveLength(0);
  expect(await page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['proofroom:reviews:v1:01']);
});

test('bad URL values, empty search and history have a way back', async ({ page }) => {
  await page.goto('/?view=list&status=invalid');
  await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^All prints/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('listitem')).toHaveCount(8);
  await page.goto('/?view=invalid&status=invalid');
  await expect(page.getByRole('button', { name: 'Grid view' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('listitem')).toHaveCount(8);
  await page.getByRole('button', { name: /^Changes/ }).click();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await page.goBack();
  await expect(page.getByRole('listitem')).toHaveCount(8);
  await page.getByRole('searchbox').fill('No such print');
  await expect(page.getByText('No matching prints')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(8);
  await page.goto('/unknown');
  await page.getByRole('link', { name: 'Return to print review' }).click();
  await expect(page.getByText('Solar Drift')).toBeVisible();
});

test('a failed catalog request can be retried', async ({ page }) => {
  const catalog = '**/assets/prints-*.json';
  await page.route(catalog, route => route.fulfill({ status: 503, body: 'private diagnostic' }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Couldn’t open');
  await expect(page.locator('body')).not.toContainText('private diagnostic');
  await page.unroute(catalog);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(8);
});

test('full browser storage retains the draft and allows retry', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Review next' }).click();
  const editor = page.getByRole('dialog');
  const note = editor.getByRole('textbox');
  const save = editor.getByRole('button', { name: 'Save review' });
  await note.fill('Keep this draft');
  await page.evaluate(() => {
    for (let size = 1024 * 1024; size > 0; size = Math.floor(size / 2)) {
      try {
        while (true) localStorage.setItem(String(localStorage.length), 'x'.repeat(size));
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error;
      }
    }
  });
  await save.click();
  await expect(editor.getByRole('alert')).toContainText('Couldn’t save');
  await expect(note).toHaveValue('Keep this draft');
  await page.evaluate(() => localStorage.clear());
  await save.click();
  await expect(editor).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Review next' }).click();
  await expect(note).toHaveValue('Keep this draft');
});

test('a narrow dialog contains keyboard focus and returns it on Escape', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Review next' });
  await expect(button).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Solar Drift' });
  const close = dialog.getByRole('button', { name: 'Close review' });
  await expect(close).toBeFocused();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.emulateMedia({ forcedColors: 'active' });
  await page.keyboard.press('Shift+Tab');
  const save = dialog.getByRole('button', { name: 'Save review' });
  await expect(save).toBeFocused();
  await expect(save).toBeInViewport();
  await expect(save).not.toHaveCSS('outline-width', '0px');
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await expect(close).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(errors).toEqual([]);
});

test('reduced motion removes the print zoom on hover', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const print = page.getByRole('button', { name: /Solar Drift/ });
  const artwork = print.locator('svg');
  await print.hover();
  await expect(artwork).not.toHaveCSS('transform', 'none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(artwork).toHaveCSS('transition-duration', '0s');
  await expect(artwork).toHaveCSS('transform', 'none');
});
