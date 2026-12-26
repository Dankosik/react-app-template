import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import type { Dispatch } from '../service/dispatch';
import { hold, north, test } from './fixture';

test.use({ trace: 'off' });

const path = `/api${north}/attachments`;
const photo = {
  name: `${randomUUID()}.png`,
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  ),
};

async function open(page: Page, service: Dispatch) {
  await page.goto(service.origin + north);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Sign in as Alex').press('Enter');
  await button('Show attachments').press('Enter');
  await expect(page.getByText('Attached photos · 0')).toBeVisible();
  return { button, input: page.getByLabel('Site photo'), submit: button('Upload photo') };
}

test('keyboard recovery, paced acceptance and exact bytes on a narrow screen', async ({ page, service }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { input, submit } = await open(page, service);
  await submit.press('Enter');
  await expect(input).toBeFocused();
  await expect(input).toHaveAccessibleDescription(/Choose a photo first/);
  expect(service.requests).not.toContain(`POST ${path}`);
  for (const [buffer, status] of [
    [Buffer.from('bad'), 415],
    [Buffer.alloc(1024 * 1024 + 1), 413],
  ] as const) {
    await input.setInputFiles({ ...photo, buffer });
    const reply = page.waitForResponse(
      response => response.url().endsWith(path) && response.request().method() === 'POST',
    );
    await page.keyboard.press('Tab');
    await expect(submit).toBeFocused();
    await page.keyboard.press('Enter');
    expect((await reply).status()).toBe(status);
    await expect(input).toBeFocused();
    await expect(input).toHaveAccessibleDescription(status === 413 ? /Choose a photo up to/ : /Choose a PNG/);
    expect(service.attachments).toHaveLength(0);
  }
  const gate = hold();
  service.nextReply({ path, method: 'POST', beforeAccept: gate.pending });
  await input.setInputFiles(photo);
  await submit.press('Enter');
  await expect.poll(() => [...service.receiving][0]?.received).toBe(photo.buffer.length);
  await expect(page.getByRole('progressbar', { name: 'Uploading photo' })).toBeVisible();
  await expect(page.getByText('Attached photos · 0')).toBeVisible();
  expect(service.attachments).toHaveLength(0);
  gate.release();
  await expect(page.getByText('Photo attached.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Attached photos' }).getByRole('listitem')).toHaveText([
    `PNG · ${photo.buffer.length} bytes`,
  ]);
  expect(service.attachments).toHaveLength(1);
  expect(service.attachments[0]?.bytes.equals(photo.buffer)).toBe(true);
  await expect(input).toHaveValue('');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(
    await page.evaluate(
      name => JSON.stringify([history.state, location.href, localStorage, sessionStorage]).includes(name),
      photo.name,
    ),
  ).toBe(false);
  await input.setInputFiles(photo);
  await submit.click();
  await expect(input).toHaveValue('');
  expect(service.attachments).toHaveLength(1);
});

test('cancel during transfer and check the receiver before retrying', async ({ page, service, context }) => {
  const { button, input, submit } = await open(page, service);
  const gate = hold();
  service.nextReply({ path, method: 'POST', beforeAccept: gate.pending });
  const link = await context.newCDPSession(page);
  await link.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: 128 * 1024,
  });
  const buffer = Buffer.concat([photo.buffer, Buffer.alloc(900 * 1024)]);
  await input.setInputFiles({ ...photo, buffer });
  await submit.click();
  await expect.poll(() => [...service.receiving][0]?.received).toBeGreaterThan(0);
  expect([...service.receiving][0]?.received).toBeLessThan(buffer.length);
  await button('Cancel upload').press('Enter');
  await expect(page.getByText(/Transfer still pending/)).toBeVisible();
  await expect(submit).toBeDisabled();
  gate.release();
  await link.detach();
  await expect.poll(() => service.receiving.size).toBe(0);
  expect(service.attachments).toHaveLength(0);
  await button('Check attachments').click();
  await expect(page.getByText(/No new photo confirmed/)).toBeVisible();
  await submit.click();
  await expect(page.getByText('Photo attached.')).toBeVisible();
  expect(service.attachments).toHaveLength(1);
  expect(service.attachments[0]?.bytes.equals(buffer)).toBe(true);
});

for (const interruption of ['cancel', 'drop'] as const) {
  test(`${interruption} after acceptance recovers by authorized read alone`, async ({ page, service }) => {
    const { button, input, submit } = await open(page, service);
    const gate = hold();
    service.nextReply({
      path,
      method: 'POST',
      ...(interruption === 'drop' ? { fault: 'dropAfter' } : { waitFor: gate.pending }),
    });
    service.nextReply({ path, method: 'GET', fault: 'problem' });
    await input.setInputFiles(photo);
    await submit.click();
    await expect.poll(() => service.attachments.length).toBe(1);
    if (interruption === 'cancel') await button('Cancel upload').click();
    await expect(page.getByText(/Couldn’t verify attachments/)).toBeVisible();
    await expect(submit).toBeDisabled();
    gate.release();
    await button('Check attachments').click();
    await expect(page.getByText('Photo attached.')).toBeVisible();
    await expect(page.getByText('Attached photos · 1')).toBeVisible();
    await expect(input).toHaveValue('');
    expect(service.requests.filter(request => request.endsWith(path))).toEqual([
      `GET ${path}`,
      `POST ${path}`,
      `GET ${path}`,
      `GET ${path}`,
    ]);
  });
}

test('changing workspace aborts the old wait and isolates the accepted photo', async ({ page, service }) => {
  const { button, input, submit } = await open(page, service);
  const gate = hold();
  service.nextReply({ path, method: 'POST', waitFor: gate.pending });
  await input.setInputFiles(photo);
  const reply = page.waitForResponse(service.origin + path);
  await submit.click();
  const request = (await reply).request();
  await page.getByRole('link', { name: 'South' }).click();
  await button('Show attachments').click();
  await expect.poll(() => request.failure() !== null).toBe(true);
  gate.release();
  await expect(page.getByText('Attached photos · 0')).toBeVisible();
  await expect(input).toHaveValue('');
  expect(service.attachments.map(({ workspace, number }) => [workspace, number])).toEqual([['north', '42']]);
  expect(service.requests.filter(request => request.endsWith(path))).toHaveLength(2);
  await page.goBack();
  await button('Show attachments').click();
  await expect(page.getByText('Attached photos · 1')).toBeVisible();
});

test('the receiver rechecks access after the first bytes arrive', async ({ page, service }) => {
  const { input, submit } = await open(page, service);
  const gate = hold();
  service.nextReply({ path, method: 'POST', beforeAccept: gate.pending });
  await input.setInputFiles(photo);
  await submit.click();
  await expect.poll(() => service.receiving.size).toBe(1);
  service.revoke('north', '42');
  gate.release();
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  await expect(input).toHaveCount(0);
  expect(service.attachments).toHaveLength(0);
});

test('expired access during recovery withdraws the list until a fresh sign-in', async ({ page, service }) => {
  const { button, input, submit } = await open(page, service);
  const gate = hold();
  service.nextReply({ path, method: 'POST', waitFor: gate.pending });
  await input.setInputFiles(photo);
  await submit.click();
  await expect.poll(() => service.attachments.length).toBe(1);
  service.expire();
  await button('Cancel upload').click();
  await expect(button('Sign in as Alex')).toBeVisible();
  gate.release();
  await expect(input).toHaveCount(0);
  await button('Sign in as Alex').click();
  await button('Show attachments').click();
  await expect(page.getByText('Attached photos · 1')).toBeVisible();
  await expect(input).toHaveValue('');
  expect(service.requests.filter(request => request === `POST ${path}`)).toHaveLength(1);
});
