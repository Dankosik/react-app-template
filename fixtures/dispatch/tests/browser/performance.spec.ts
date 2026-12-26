import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { hold, north, test } from './fixture';

test.use({ trace: 'off', viewport: { width: 1280, height: 720 } });

const queue = '/workspaces/north/orders';
const queueAsset = /\/assets\/queue-[^/]+\.js$/;

async function signIn(page: Page, origin: string) {
  const login = await page.request.post(`${origin}/auth/login`, {
    headers: { Origin: origin, 'X-CSRF': '1', 'X-Principal': 'alex' },
  });
  expect(login.status()).toBe(200);
}

test('direct detail, first queue and long list with cold and warm assets', async ({
  page,
  service,
  browser,
}) => {
  await signIn(page, service.origin);
  // Measure DOM commits and input events in the browser, outside Playwright's polling interval.
  await page.addInitScript(() => {
    const stages = ['#draft', '#order-42', '.queue-virtual #order-42'];
    const observer = new MutationObserver(() => {
      const target = stages[0];
      if (target && document.querySelector(target)) {
        performance.mark(target);
        stages.shift();
        if (!stages.length) observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener(
      'click',
      event => {
        if (event.target instanceof HTMLAnchorElement) performance.mark(event.target.pathname);
      },
      true,
    );
    document.addEventListener('change', () => performance.mark('view'), true);
    document.addEventListener(
      'keydown',
      event => {
        if (event.key === 'End') performance.mark('end');
      },
      true,
    );
    document.addEventListener('focusin', event => {
      if (event.target instanceof Element && event.target.id === 'order-1498') performance.mark('last');
    });
  });
  for (const cache of ['cold', 'warm']) {
    const start = service.requests.length;
    await page.goto(service.origin + north);
    await expect(page.getByLabel('Draft note')).toBeEditable();
    await expect(page.getByText('Orders in workspace · 1,001')).toBeVisible();
    expect(service.requests.slice(start).sort()).toEqual(
      ['GET /auth/session', `GET /api${north}`, `GET /api${queue}`].sort(),
    );
    const navigation = service.requests.length;
    await page.getByRole('link', { name: 'Dispatch' }).press('Enter');
    await page.getByRole('link', { name: 'Open North queue' }).press('Enter');
    const first = page.getByRole('link', { name: 'Open order 42', exact: true });
    await expect(first).toBeVisible();
    expect(service.requests.slice(navigation)).toEqual(['GET /auth/session', `GET /api${queue}`]);
    await page.getByRole('combobox', { name: 'View' }).selectOption('virtual');
    await expect(page.getByRole('list', { name: 'Orders on this page' })).toBeVisible();
    await first.press('End');
    const last = page.getByRole('link', { name: 'Open order 1498' });
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport();
    const sample = await page.evaluate(path => {
      const resources = [
        ...performance.getEntriesByType('navigation'),
        ...performance.getEntriesByType('resource'),
      ] as PerformanceResourceTiming[];
      return {
        detail: performance.measure('entry', { end: '#draft' }).duration,
        queue: performance.measure('queue', path, '#order-42').duration,
        virtual: performance.measure('virtual', 'view', '.queue-virtual #order-42').duration,
        end: performance.measure('jump', 'end', 'last').duration,
        resources: resources.map(({ name, transferSize, encodedBodySize, startTime, duration }) => ({
          path: new URL(name).pathname,
          transferSize,
          encodedBodySize,
          startTime,
          duration,
        })),
      };
    }, queue);
    console.log(JSON.stringify({ browser: browser.version(), cache, ...sample }));
    expect(service.requests.slice(navigation + 2)).toEqual([`GET /api${queue}`]);
  }
});

test('detail skips queue code and styles, queue data starts even with its script held', async ({
  page,
  service,
}) => {
  const modules = readFileSync(join(import.meta.dirname, '../../.checks/modules.txt'), 'utf8');
  const chunks = modules.split(/^(?=assets\/.*\.js$)/m);
  const chunk = chunks.find(part => part.includes('/product/queue.tsx'));
  const script = `/${chunk?.split('\n')[0]}`;
  expect(script).toMatch(queueAsset);
  for (const id of [
    '/product/queue-virtual.tsx',
    '/product/queue-table.tsx',
    '/product/queue.css',
    '/product/queue-virtual.css',
    '/product/queue-table.css',
    '@tanstack/react-virtual',
  ]) {
    expect(chunk).toContain(id);
  }
  await signIn(page, service.origin);
  const requests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/assets/queue-')) requests.push(path);
  });
  await page.goto(service.origin + north);
  await expect(page.getByLabel('Draft note')).toBeEditable();
  await expect(page.getByText('Orders in workspace · 1,001')).toBeVisible();
  await page.getByRole('link', { name: 'Dispatch' }).press('Enter');
  expect(requests).toEqual([]);
  const gate = hold();
  await page.route(queueAsset, async route => {
    await gate.pending;
    await route.continue();
  });
  const start = service.requests.length;
  const data = page.waitForResponse(response => new URL(response.url()).pathname === `/api${queue}`);
  try {
    await page.getByRole('link', { name: 'Open North queue' }).press('Enter');
    await expect(page.getByText('Loading queue…')).toBeVisible();
    expect((await data).status()).toBe(200);
  } finally {
    gate.release();
  }
  await expect(page.getByRole('listitem')).toHaveCount(25);
  expect(requests.filter(path => path.endsWith('.js'))).toEqual([script]);
  expect(requests.filter(path => path.endsWith('.css'))).toHaveLength(1);
  expect(service.requests.slice(start)).toEqual(['GET /auth/session', `GET /api${queue}`]);
});

test('a failed queue import offers explicit keyboard reload at the requested page', async ({
  page,
  service,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page, service.origin);
  // The browser may try both modulepreload and the import itself.
  await page.route(queueAsset, route => route.abort());
  const url = `${service.origin}${queue}?prefix=10&page=2`;
  const data = page.waitForResponse(response => new URL(response.url()).pathname === `/api${queue}`);
  let documents = 0;
  page.on('request', request => {
    if (request.resourceType() === 'document') documents++;
  });
  await page.goto(url);
  await expect(page.getByRole('alert')).toHaveText('Couldn’t load the queue.');
  expect((await data).status()).toBe(200);
  expect(documents).toBe(1);
  await page.unroute(queueAsset);
  await page.getByRole('button', { name: 'Reload queue' }).press('Enter');
  await expect(page.getByRole('link', { name: 'Open order 1025' })).toBeVisible();
  await expect(page).toHaveURL(url);
  expect(documents).toBe(2);
  expect(service.requests.filter(path => path.endsWith('/orders'))).toHaveLength(2);
});

test('switching workspace cancels the old page while its screen is still loading', async ({
  page,
  service,
}) => {
  await signIn(page, service.origin);
  const code = hold();
  const body = hold();
  const path = `/api${queue}`;
  service.nextReply({ path, waitFor: body.pending });
  await page.route(queueAsset, async route => {
    await code.pending;
    await route.continue();
  });
  const started = page.waitForResponse(response => new URL(response.url()).pathname === path);
  const cancelled = page.waitForEvent('requestfailed', request => new URL(request.url()).pathname === path);
  try {
    await page.goto(service.origin + queue);
    expect((await started).status()).toBe(200);
    await expect(page.getByText('Loading queue…')).toBeVisible();
    await page.getByRole('link', { name: 'South' }).press('Enter');
    await cancelled;
  } finally {
    body.release();
    code.release();
  }
  await expect(page.getByRole('listitem')).toContainText('Replace pump seal');
  expect(service.requests.filter(request => request.startsWith('GET /api/'))).toEqual([
    `GET ${path}`,
    'GET /api/workspaces/south/orders',
  ]);
});
