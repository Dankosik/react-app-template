import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import type { Dispatch } from '../service/dispatch';
import { deliverLate, hold, north, south, test } from './fixture';

test.use({ trace: 'off', viewport: { width: 320, height: 640 } });

const path = `/api${south}/visits`;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const reads = (service: Dispatch) => service.requests.filter(r => r.startsWith(`GET ${path}/`));

async function enter(page: Page, service: Dispatch) {
  await page.goto(service.origin + south);
  await button(page, 'Sign in as Alex').press('Enter');
  await expect(button(page, 'Request visit')).toBeVisible();
}

for (const fault of ['dropBefore', 'dropAfter', 'invalid'] as const) {
  test(`${fault} recovers once with original scope, key and payload`, async ({ page, service }) => {
    const note = randomUUID();
    const keys: (string | undefined)[] = [];
    page.on('request', request => {
      if (request.url() === service.origin + path) keys.push(request.headers()['idempotency-key']);
    });
    await enter(page, service);
    service.nextReply({ path, fault });
    const input = page.getByLabel('Site visit instructions');
    await input.fill(note);
    await input.press('Enter');
    await expect(page.getByText('Outcome unknown.', { exact: false })).toBeVisible();
    await expect(input).not.toBeEditable();
    expect(
      await page.evaluate(
        marker =>
          JSON.stringify([localStorage, sessionStorage, location.href, history.state]).includes(marker),
        note,
      ),
    ).toBe(false);
    expect(service.visits).toHaveLength(fault === 'dropBefore' ? 0 : 1);
    expect(service.visitKeys).toHaveLength(1);
    const original = service.visits[0]?.receipt;
    await button(page, 'Recover request').press('Enter');
    await expect(page.getByText('Visit request accepted.', { exact: false })).toBeVisible();
    await expect(page.getByText('Scheduling pending.', { exact: false })).toBeVisible();
    expect(service.visits).toHaveLength(1);
    const [visit] = service.visits;
    if (!visit) throw new Error('Missing acceptance');
    expect(visit.note === note).toBe(true);
    expect(keys).toEqual([visit.key, visit.key]);
    expect(service.visitKeys).toEqual(keys);
    if (original) expect(visit.receipt).toBe(original);
    const result = fault === 'dropBefore' ? 'scheduled' : 'declined';
    service.settle(visit.receipt, result);
    await expect(page.getByText(`Visit ${result}.`)).toBeVisible();
    expect(service.visits).toHaveLength(1);
    expect(service.requests.filter(r => r === `POST ${path}`)).toHaveLength(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('double gestures and concurrent duplicate requests share one effect until a deliberate second visit', async ({
  page,
  service,
}) => {
  await enter(page, service);
  const gate = hold();
  service.nextReply({ path, beforeAccept: gate.pending });
  const input = page.getByLabel('Site visit instructions');
  await input.fill('Ring twice');
  await button(page, 'Request visit').dblclick();
  await input.press('Enter');
  await expect.poll(() => service.visitKeys.length).toBe(1);
  const key = service.visitKeys[0];
  if (!key) throw new Error('Missing intent');
  const duplicate = await page.evaluate(
    async ({ path, key }) => {
      const response = await fetch(path, {
        method: 'POST',
        headers: {
          'X-Principal': 'alex',
          'X-CSRF': '1',
          'Idempotency-Key': key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ note: 'Ring twice' }),
      });
      return [response.status, (await response.json()).code];
    },
    { path, key },
  );
  expect(duplicate).toEqual([409, 'in_progress']);
  expect(service.visits).toHaveLength(0);
  gate.release();
  await button(page, 'Prepare another visit').press('Enter');
  expect(service.visits).toHaveLength(1);
  await input.press('Enter');
  await input.press('Enter');
  await expect(button(page, 'Prepare another visit')).toBeVisible();
  expect(service.visits.map(v => v.note)).toEqual(['Ring twice', 'Ring twice']);
  expect(service.visitKeys).toEqual([key, key, service.visits[1]?.key]);
  expect(service.visits[1]?.key).not.toBe(key);
});

for (const kind of ['mismatch', 'expired', 'unsupported'] as const) {
  test(`${kind} blocks further recovery and never starts another visit`, async ({ page, service }) => {
    await enter(page, service);
    service.nextReply({ path, fault: 'dropAfter' });
    await button(page, 'Request visit').click();
    await expect(button(page, 'Recover request')).toBeVisible();
    if (kind === 'mismatch') {
      // Change the wire payload while leaving the UI's captured intent untouched.
      await page.route(service.origin + path, route => route.continue({ postData: { note: 'Different' } }));
    } else if (kind === 'expired') service.advance(300000);
    else service.disableReplay();
    await button(page, 'Recover request').click();
    const reason = {
      mismatch: 'original request differs',
      expired: 'window expired',
      unsupported: 'Replay is unavailable',
    };
    await expect(page.getByRole('alert')).toContainText(reason[kind]);
    await expect(page.getByRole('alert')).toContainText('Outcome unresolved');
    await expect(button(page, 'Recover request')).toHaveCount(0);
    await expect(button(page, 'Request visit')).toHaveCount(0);
    expect(service.visits).toHaveLength(1);
    expect(service.visitKeys).toEqual([service.visits[0]?.key, service.visits[0]?.key]);
  });
}

async function startWatch(page: Page, service: Dispatch) {
  await page.clock.install();
  await enter(page, service);
  await button(page, 'Request visit').click();
  await expect(page.getByText('Scheduling pending.', { exact: false })).toBeVisible();
  const receipt = service.visits[0]?.receipt;
  if (!receipt) throw new Error('Missing receipt');
  expect(reads(service)).toEqual([`GET ${path}/${receipt}`]);
  return receipt;
}

test('each watch honors server pacing, stops after three reads and can resume', async ({ page, service }) => {
  const receipt = await startWatch(page, service);
  const response = await page.waitForResponse(`${service.origin}${path}/${receipt}`);
  expect(response.headers()['retry-after']).toBe('1');
  await expect(button(page, 'Resume tracking')).toBeVisible();
  await page.clock.fastForward(60000);
  expect(reads(service)).toHaveLength(3);
  service.settle(receipt, 'scheduled');
  await button(page, 'Resume tracking').click();
  await expect(page.getByText('Visit scheduled.')).toBeVisible();
  await page.clock.fastForward(60000);
  expect(reads(service)).toHaveLength(4);
  expect(service.visitKeys).toHaveLength(1);
});

test('stop, reload and reopen only an authorized reference', async ({ page, service }) => {
  const receipt = await startWatch(page, service);
  const reference = await page.locator('form code').innerText();
  await button(page, 'Stop tracking').click();
  await expect(button(page, 'Resume tracking')).toBeVisible();
  await page.clock.fastForward(60000);
  expect(reads(service)).toHaveLength(1);
  service.settle(receipt, 'declined');
  await page.reload();
  const input = page.getByLabel('Receipt reference');
  await expect(input).toHaveValue('');
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  for (const invalid of [
    'https://example.invalid/',
    'alex:south:42:..',
    `alex:north:42:${receipt}`,
    `blair:south:42:${receipt}`,
  ]) {
    await input.fill(invalid);
    await input.press('Enter');
    await expect(page.getByRole('alert')).toContainText('this account and order');
  }
  expect(requests).toEqual([]);
  await input.fill(reference);
  await input.press('Enter');
  await expect(page.getByText('Visit declined.')).toBeVisible();
  expect(reads(service)).toHaveLength(2);
  expect(service.visits).toHaveLength(1);
  expect(service.visitKeys).toHaveLength(1);
});

test('a late receipt error for Alex cannot withdraw Blair’s workspace', async ({ page, service }) => {
  const receipt = await startWatch(page, service);
  const reference = await page.locator('form code').innerText();
  await deliverLate(page, `${south}/visits/${receipt}`);
  await page.reload();
  const gate = hold();
  const statusPath = `${path}/${receipt}`;
  service.nextReply({ path: statusPath, fault: 'unauthenticated', waitFor: gate.pending });
  const response = page.waitForResponse(service.origin + statusPath);
  await page.getByLabel('Receipt reference').fill(reference);
  await button(page, 'Open receipt').click();
  const held = await response;
  expect(held.status()).toBe(401);
  await button(page, 'Sign out').click();
  await button(page, 'Sign in as Blair').click();
  await expect(button(page, 'Request visit')).toBeVisible();
  gate.release();
  expect(await held.json()).toMatchObject({ status: 401 });
  await button(page, 'Refresh').click();
  await expect(button(page, 'Refresh')).toBeEnabled();
  await expect(page.getByText('Blair / south / Work order 42')).toBeVisible();
  await expect(page.getByLabel('Receipt reference')).toHaveValue('');
  expect(reads(service)).toHaveLength(2);
});

for (const reason of ['leave', 'revoked', 'resume'] as const) {
  test(`${reason} stops the previous watch`, async ({ page, service }) => {
    const receipt = await startWatch(page, service);
    if (reason === 'revoked') {
      service.revoke('south', '42');
      await page.clock.fastForward(1000);
      await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
      expect(service.decisions.at(-1)).toMatchObject({ status: 403, path: `${path}/${receipt}` });
    } else if (reason === 'leave') {
      await page.getByRole('link', { name: 'North' }).click();
      await expect(page).toHaveURL(service.origin + north);
      await expect(page.getByText('Check dock lights', { exact: true })).toBeVisible();
    } else {
      const resumed = page.waitForResponse(`${service.origin}/auth/session`);
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      expect((await resumed).status()).toBe(200);
      await expect(button(page, 'Prepare another visit')).toBeVisible();
    }
    await page.clock.fastForward(60000);
    await expect(button(page, 'Stop tracking')).toHaveCount(0);
    expect(reads(service)).toHaveLength(reason === 'revoked' ? 2 : 1);
  });
}
