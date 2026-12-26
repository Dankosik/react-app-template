import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { hold, north } from './fixture';
import { test } from './releases';

const queue = '/workspaces/north/orders';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function open(page: Page, origin: string) {
  const documents: string[] = [];
  const probes: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (request.isNavigationRequest()) documents.push(path);
    if (path === '/' && request.resourceType() === 'fetch') probes.push(path);
  });
  await page.goto(origin + north);
  await button(page, 'Sign in as Alex').press('Enter');
  await expect(button(page, 'Refresh')).toBeEnabled();
  return { documents, probes };
}

test('a retired queue keeps the editor until keyboard discard on a narrow screen', async ({
  page,
  service,
  releases,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const old = service.origin + releases.queue('A');
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  const { documents, probes } = await open(page, service.origin);
  await button(page, 'Edit order').press('Enter');
  const title = page.getByLabel('Title', { exact: true });
  await title.fill('Check lamps');
  expect(requests).not.toContain(old);
  releases.activate('B');
  releases.retireQueue('A');
  const miss = page.waitForResponse(old);
  const trigger = button(page, 'Open queue');
  const stay = button(page, 'Stay on this order');
  const discard = button(page, 'Discard and reload queue');
  await trigger.press('Enter');
  expect((await miss).status()).toBe(404);
  await expect(page.getByRole('alert')).toHaveText('The app version changed. Reload to open the queue.');
  await expect(page.getByText(/Leaving clears unsaved work/)).toBeVisible();
  await expect(title).toHaveValue('Check lamps');
  await expect(stay).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(discard).toBeFocused();
  await expect(discard).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(title).toHaveValue('Check lamps');
  await title.fill('Review lighting');
  await trigger.press('Enter');
  await expect(discard).toBeVisible();
  await expect(title).toHaveValue('Review lighting');
  expect(documents).toEqual([north]);
  expect(probes).toHaveLength(2);
  const start = service.requests.length;
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(service.origin + queue);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pending orders (B)');
  await expect(page.getByRole('link', { name: 'Open order 42' })).toBeVisible();
  expect(requests).toContain(service.origin + releases.queue('B'));
  expect(documents).toEqual([north, queue]);
  expect(service.requests.slice(start)).toEqual(['GET /auth/session', `GET /api${queue}`]);
  expect(service.requests.some(request => request.startsWith('PUT '))).toBe(false);
  expect(service.edits).toHaveLength(0);
});

for (const fault of ['offline', 'interrupted']) {
  test(`an ${fault} queue load preserves work without claiming an upgrade`, async ({
    page,
    context,
    service,
    releases,
  }) => {
    const { documents } = await open(page, service.origin);
    const note = page.getByLabel('Draft note', { exact: true });
    await note.fill('Inspect first');
    const chunk = service.origin + releases.queue('A');
    if (fault === 'offline') await context.setOffline(true);
    else await page.route(chunk, route => route.abort());
    const failed = page.waitForEvent('requestfailed', request => request.url() === chunk);
    await button(page, 'Open queue').press('Enter');
    await failed;
    await expect(page.getByRole('alert')).toHaveText(
      'Couldn’t open the queue. Check your connection before reloading.',
    );
    await expect(note).toHaveValue('Inspect first');
    await note.fill('Check the dock');
    if (fault === 'offline') await context.setOffline(false);
    else await page.unroute(chunk);
    await expect(note).toHaveValue('Check the dock');
    expect(documents).toEqual([north]);
    await button(page, 'Discard and reload queue').press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pending orders');
    await expect(page.getByRole('link', { name: 'Open order 42' })).toBeVisible();
    expect(documents).toEqual([north, queue]);
    expect(service.edits).toHaveLength(0);
  });
}

test('a service failure after cutover retries the read without a version check', async ({
  page,
  service,
  releases,
}) => {
  const { documents, probes } = await open(page, service.origin);
  await button(page, 'Edit order').press('Enter');
  const title = page.getByLabel('Title', { exact: true });
  await title.fill('Check lamps');
  releases.activate('B');
  const path = `/api${north}`;
  service.nextReply({ path, fault: 'problem' });
  const collection = hold();
  service.nextReply({ method: 'GET', path: `/api${queue}`, waitFor: collection.pending });
  const start = service.requests.length;
  await button(page, 'Refresh').press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Couldn’t refresh the work order.');
  const retry = button(page, 'Try again');
  await expect(retry).toBeDisabled();
  collection.release();
  await expect(retry).toBeEnabled();
  await retry.press('Enter');
  await expect(button(page, 'Refresh')).toBeEnabled();
  await expect(title).toHaveValue('Check lamps');
  expect(service.requests.slice(start).sort()).toEqual([
    `GET /api${queue}`,
    `GET /api${queue}`,
    `GET ${path}`,
    `GET ${path}`,
  ]);
  expect(probes).toHaveLength(0);
  expect(documents).toEqual([north]);
});

test('a queue failure cannot drop the only recovery key for an unknown visit', async ({
  page,
  service,
  releases,
}) => {
  const { documents } = await open(page, service.origin);
  service.nextReply({ method: 'POST', path: `/api${north}/visits`, fault: 'dropAfter' });
  await button(page, 'Request visit').press('Enter');
  await expect(button(page, 'Recover request')).toBeVisible();
  releases.activate('B');
  releases.retireQueue('A');
  await button(page, 'Open queue').press('Enter');
  await expect(page.getByText('Check the visit request before leaving.')).toBeVisible();
  await expect(page.getByRole('button', { name: /reload queue/i })).toHaveCount(0);
  expect(service.visitKeys).toHaveLength(1);
  await button(page, 'Recover request').press('Enter');
  await expect(page.getByText('Copy your receipt reference before leaving.')).toBeVisible();
  await expect(button(page, 'Discard and reload queue')).toBeVisible();
  expect(service.visitKeys).toHaveLength(2);
  expect(new Set(service.visitKeys).size).toBe(1);
  expect(service.visits).toHaveLength(1);
  expect(documents).toEqual([north]);
});

test('typing during a successful module load requires a fresh decision', async ({
  page,
  service,
  releases,
}) => {
  const { documents, probes } = await open(page, service.origin);
  const delay = hold();
  const chunk = service.origin + releases.queue('A');
  await page.route(chunk, async route => {
    await delay.pending;
    await route.continue();
  });
  const started = page.waitForRequest(chunk);
  await button(page, 'Open queue').press('Enter');
  await started;
  const instructions = page.getByLabel('Site visit instructions (optional)');
  await instructions.fill('Call first');
  delay.release();
  await expect(button(page, 'Discard and open queue')).toBeVisible();
  await expect(instructions).toBeFocused();
  await button(page, 'Stay on this order').press('Enter');
  await expect(instructions).toHaveValue('Call first');
  await instructions.fill('');
  await button(page, 'Open queue').press('Enter');
  await expect(page.getByRole('link', { name: 'Open order 42' })).toBeVisible();
  expect(probes).toHaveLength(0);
  expect(documents).toEqual([north]);
});
