import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import type { Dispatch } from '../service/dispatch';
import { north, test } from './fixture';

test.use({ trace: 'off', viewport: { width: 320, height: 640 } });

function consent(page: Page) {
  return page.getByRole('checkbox', { name: 'Send error reports until reload' });
}

async function failRefresh(page: Page, service: Dispatch, problemDetail: string) {
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
  service.nextReply({ path: `/api${north}`, fault: 'problem', problemDetail });
  const failure = page.waitForResponse(`${service.origin}/api${north}`);
  await page.getByRole('button', { name: 'Refresh', exact: true }).press('Enter');
  expect((await (await failure).json()).detail === problemDetail).toBe(true);
  await expect(page.getByRole('alert')).toHaveText('Couldn’t refresh the work order.');
}

async function retry(page: Page) {
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Try again', exact: true }).press('Enter');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
}

test('only a category, release and new reference reach the sink on service and route failures', async ({
  page,
  service,
}) => {
  const identifier = randomUUID();
  const query = randomUUID();
  const draft = randomUUID();
  const detail = randomUUID();
  const { reports } = service.diagnostics;
  const destinations: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && !request.url().endsWith('/auth/login')) {
      destinations.push(request.url());
    }
  });
  await page.goto(`${service.origin}/workspaces/north/orders/${identifier}?note=${query}`);
  await expect(page.getByRole('heading', { name: 'Couldn’t open this link' })).toBeVisible();
  await expect(consent(page)).not.toBeChecked();
  await page.getByRole('link', { name: 'Open North work order 42' }).press('Enter');
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  await page.getByLabel('Draft note', { exact: true }).fill(draft);
  expect(reports).toHaveLength(0);
  await consent(page).press('Space');
  await expect(consent(page)).toBeChecked();
  await failRefresh(page, service, detail);
  await expect.poll(() => reports.length).toBe(1);
  await retry(page);
  expect((await page.getByLabel('Draft note', { exact: true }).inputValue()) === draft).toBe(true);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Couldn’t open this link' })).toBeVisible();
  await expect.poll(() => reports.length).toBe(2);
  const destination = `${service.origin}/api/diagnostics`;
  expect(destinations).toEqual([destination, destination]);
  const sent = JSON.stringify(reports);
  for (const marker of [identifier, query, draft, detail, 'alex', 'north']) {
    expect(sent.includes(marker)).toBe(false);
  }
  for (const [index, report] of reports.entries()) {
    expect(report.url).toBe('/api/diagnostics');
    expect(report.method).toBe('POST');
    expect(report.headers.host).toBe(new URL(service.origin).host);
    for (const name of ['referer', 'authorization', 'cookie', 'x-principal', 'x-csrf']) {
      expect(Object.hasOwn(report.headers, name), name).toBe(false);
    }
    expect(report.body).toEqual({
      category: index === 0 ? 'orders-unavailable' : 'route-failure',
      release: 'dispatch-6',
      reference: expect.stringMatching(/^[\da-f-]{36}$/),
    });
  }
  const references = reports.map(report => (report.body as { reference: string }).reference);
  expect(new Set(references).size).toBe(2);
  await expect(page.getByText(`Latest report reference · ${references[1]}`)).toBeVisible();
});

test('a rejected or stalled report cannot block recovery, recurse or outlive consent', async ({
  page,
  service,
}) => {
  const sink = service.diagnostics;
  const destination = `${service.origin}/api/diagnostics`;
  await page.goto(service.origin + north);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  const draft = randomUUID();
  const field = page.getByLabel('Draft note', { exact: true });
  await field.fill(draft);
  for (let i = 0; i < 2; i++) {
    await consent(page).check();
    await consent(page).uncheck();
  }
  await consent(page).check();
  sink.mode = 'reject';
  const rejection = page.waitForResponse(destination);
  await failRefresh(page, service, randomUUID());
  expect((await rejection).status()).toBe(503);
  await retry(page);
  expect(sink.reports).toHaveLength(1);

  sink.mode = 'stall';
  await failRefresh(page, service, randomUUID());
  await expect.poll(() => sink.pending).toBe(1);
  await retry(page);
  expect(sink.pending).toBe(1);
  expect((await field.inputValue()) === draft).toBe(true);
  await consent(page).uncheck();
  await expect.poll(() => sink.pending).toBe(0);
  await failRefresh(page, service, randomUUID());
  await retry(page);
  expect(sink.reports).toHaveLength(2);
  expect(service.requests.filter(request => request === 'POST /api/diagnostics')).toHaveLength(2);
});

test('access recovery does not wait for a stalled sink and reloading resets consent', async ({
  page,
  service,
}) => {
  const sink = service.diagnostics;
  sink.mode = 'stall';
  await page.goto(service.origin + north);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Check dock lights' })).toBeVisible();
  await consent(page).check();
  service.nextReply({ path: `/api${north}`, fault: 'forbidden' });
  await page.getByRole('button', { name: 'Refresh', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  await expect.poll(() => sink.pending).toBe(1);
  await page.getByRole('button', { name: 'Check access' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Check dock lights' })).toBeVisible();
  expect(sink.pending).toBe(1);
  await expect.poll(() => sink.pending).toBe(0);
  expect(sink.reports).toHaveLength(1);
  expect(sink.reports[0]?.body).toMatchObject({ category: 'orders-denied' });
  await page.reload();
  await expect(consent(page)).not.toBeChecked();
  await expect(page.getByRole('heading', { name: 'Check dock lights' })).toBeVisible();
  await failRefresh(page, service, randomUUID());
  await retry(page);
  expect(sink.reports).toHaveLength(1);
});
