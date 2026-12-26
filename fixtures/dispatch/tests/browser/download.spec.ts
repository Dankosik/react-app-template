import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { deliverLate, hold, north, south, test } from './fixture';

test.use({ trace: 'off', viewport: { width: 320, height: 680 } });

const path = `/api${north}/report`;
const northBytes = Buffer.from('Dispatch north/42\nCheck dock lights · Pier 6\n');
const southBytes = Buffer.from('Dispatch south/42\nReplace pump seal · Station 12\n');

async function enter(page: Page, origin: string) {
  await page.goto(origin + north);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  const control = page.getByRole('button', { name: 'Download report' });
  await expect(control).toBeVisible();
  return control;
}

async function verifyFile(page: Page, bytes: Buffer, name = 'Bericht-Küste-42.txt') {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download report' }).press('Enter');
  const file = await pending;
  expect(file.suggestedFilename()).toBe(name);
  expect(await readFile(await file.path())).toEqual(bytes);
  await expect(page.getByText('Report offered to your browser.')).toBeVisible();
}

test('download the seeded UTF-8 bytes with a safe filename and keep the order URL', async ({
  page,
  service,
}) => {
  await enter(page, service.origin);
  expect(service.requests).not.toContain(`GET ${path}`);
  await verifyFile(page, northBytes);
  for (const report of ['missingName', 'unsafeName'] as const) {
    service.nextReply({ path, report });
    await verifyFile(page, northBytes, 'report-42.txt');
  }
  await expect(page).toHaveURL(service.origin + north);
  expect(service.decisions.filter(item => item.path === path)).toEqual(
    Array(3).fill({ path, principal: 'alex', status: 200 }),
  );
});

test('reject invalid and interrupted replies and recover by keyboard', async ({ page, service }) => {
  const control = await enter(page, service.origin);
  const files: string[] = [];
  page.on('download', file => files.push(file.suggestedFilename()));
  for (const fault of ['problem', 'login', 'wrongOrder', 'oversize', 'truncated'] as const) {
    service.nextReply(fault === 'problem' ? { path, fault } : { path, report: fault });
    const reply = page.waitForResponse(service.origin + path);
    await control.press('Enter');
    expect((await reply).status()).toBe(fault === 'problem' ? 503 : 200);
    await expect(page.getByText('Couldn’t download the report. Try again.')).toBeVisible();
    await expect(control).toBeFocused();
    await expect(control).toBeInViewport();
    await expect(page.getByText('Report offered to your browser.')).toHaveCount(0);
  }
  await verifyFile(page, northBytes);
  expect(files).toEqual(['Bericht-Küste-42.txt']);
});

test('expiry and denial withdraw access without offering the report', async ({ page, service }) => {
  const control = await enter(page, service.origin);
  const files: string[] = [];
  page.on('download', file => files.push(file.suggestedFilename()));
  const gate = hold();
  service.nextReply({ path, waitFor: gate.pending });
  const held = page.waitForResponse(service.origin + path);
  await control.press('Enter');
  expect((await held).status()).toBe(200);
  service.expire();
  gate.release();
  await expect(page.getByText('Couldn’t download the report. Try again.')).toBeVisible();
  await control.press('Enter');
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  await expect(control).toBeVisible();
  service.revoke('north', '42');
  await control.press('Enter');
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  await expect(control).toHaveCount(0);
  expect(service.decisions.filter(item => item.path === path).map(item => item.status)).toEqual([
    200, 401, 403,
  ]);
  await page.getByRole('link', { name: 'South' }).press('Enter');
  await expect(page).toHaveURL(service.origin + south);
  await verifyFile(page, southBytes);
  expect(files).toHaveLength(1);
});

test('cancel a held body and retry without leaving the order', async ({ page, service }) => {
  const control = await enter(page, service.origin);
  const gate = hold();
  service.nextReply({ path, waitFor: gate.pending });
  const held = page.waitForResponse(service.origin + path);
  await control.press('Enter');
  await held;
  const cancelled = page.waitForEvent('requestfailed', request => request.url() === service.origin + path);
  await page.getByRole('button', { name: 'Cancel download' }).press('Enter');
  await cancelled;
  gate.release();
  await expect(control).toBeFocused();
  await verifyFile(page, northBytes);
});

test('a late complete North report cannot be handed off in South', async ({ page, service }) => {
  await deliverLate(page, `${north}/report`);
  const control = await enter(page, service.origin);
  const files: string[] = [];
  page.on('download', file => files.push(file.suggestedFilename()));
  const gate = hold();
  service.nextReply({ path, waitFor: gate.pending });
  const held = page.waitForResponse(service.origin + path);
  await control.press('Enter');
  const response = await held;
  await page.getByRole('link', { name: 'South' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Replace pump seal' })).toBeVisible();
  gate.release();
  expect(await response.body()).toEqual(northBytes);
  await verifyFile(page, southBytes);
  expect(files).toHaveLength(1);
});
