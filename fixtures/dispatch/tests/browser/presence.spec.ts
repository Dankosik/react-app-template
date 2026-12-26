import { once } from 'node:events';
import { expect, type Page } from '@playwright/test';
import { north, south, test } from './fixture';

test.use({ trace: 'off' });

async function enter(page: Page, url: string, account: 'Alex' | 'Blair') {
  await page.goto(url);
  await page.getByRole('button', { name: `Sign in as ${account}` }).press('Enter');
  await page.getByRole('button', { name: 'Join room' }).press('Enter');
  await expect(page.getByText(/^Viewing now/)).toContainText(account);
}

async function rejectedJoin(page: Page, frame: string) {
  return page.evaluate(
    message =>
      new Promise(resolve => {
        const socket = new WebSocket('/api/presence');
        let frames = 0;
        socket.onopen = () => socket.send(message);
        socket.onmessage = () => frames++;
        socket.onclose = event => resolve({ code: event.code, frames });
      }),
    frame,
  );
}

test('viewers share a South room, duplicate tabs count once and North denies Blair', async ({
  page,
  browser,
  context,
  service,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await enter(page, service.origin + south, 'Alex');
  const other = await browser.newContext();
  try {
    const blair = await other.newPage();
    await enter(blair, service.origin + south, 'Blair');
    const both = 'Viewing now · Alex, Blair';
    await expect(page.getByText(both, { exact: true })).toBeVisible();
    await expect(blair.getByText(both, { exact: true })).toBeVisible();
    const duplicate = await context.newPage();
    await duplicate.goto(service.origin + south);
    await duplicate.getByRole('button', { name: 'Join room' }).click();
    await expect(duplicate.getByText(both, { exact: true })).toBeVisible();
    expect(service.presence.connections).toBe(3);
    await duplicate.close();
    await page.getByRole('link', { name: 'North' }).click();
    const newRoom = page.waitForEvent('websocket');
    await page.getByRole('button', { name: 'Join room' }).press('Enter');
    await expect(page.getByText('Viewing now · Alex', { exact: true })).toBeVisible();
    await expect(blair.getByText('Viewing now · Blair', { exact: true })).toBeVisible();
    const late = JSON.stringify({ workspace: 'south', number: '42', viewers: ['alex', 'blair'] });
    const received = (await newRoom).waitForEvent('framereceived', event => event.payload === late);
    const peer = service.presence.socket('alex');
    peer.send('{');
    peer.send(JSON.stringify({ workspace: 'north', number: '42', viewers: ['alex', 'unknown'] }));
    peer.send(late);
    await received;
    expect(await page.getByText(/^Viewing now/).textContent()).toBe('Viewing now · Alex');
    const target = { principal: 'blair', workspace: 'north', number: '42' };
    expect(await rejectedJoin(blair, JSON.stringify(target))).toEqual({ code: 4403, frames: 0 });
    expect(await rejectedJoin(blair, JSON.stringify({ ...target, principal: 'alex' }))).toEqual({
      code: 4401,
      frames: 0,
    });
    expect(await rejectedJoin(blair, '{')).toEqual({ code: 1007, frames: 0 });
    await blair.getByRole('button', { name: 'Leave room' }).press('Enter');
    await expect.poll(() => service.presence.connections).toBe(1);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect.poll(() => service.presence.connections).toBe(0);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(await rejectedJoin(page, JSON.stringify(target))).toEqual({ code: 4401, frames: 0 });
  } finally {
    await other.close();
  }
});

test('a silent connection expires and reconnects with a new snapshot', async ({ page, browser, service }) => {
  await enter(page, service.origin + south, 'Alex');
  const blair = await browser.newPage();
  try {
    await enter(blair, service.origin + south, 'Blair');
    await expect(page.getByText('Viewing now · Alex, Blair')).toBeVisible();
    const peer = service.presence.socket('alex');
    const expired = once(peer, 'close');
    peer.pause();
    await blair.getByRole('button', { name: 'Leave room' }).click();
    await expired;
    expect(service.presence.connections).toBe(0);
    await expect(page.getByText('Viewing now · Alex', { exact: true })).toBeVisible();
    expect(service.presence.attempts).toBe(3);
    expect(service.presence.socket('alex')).not.toBe(peer);
    service.presence.interrupt('alex');
    await expect.poll(() => service.presence.attempts).toBe(4);
    await expect(page.getByText('Viewing now · Alex')).toBeVisible();
    service.presence.interrupt('alex');
    await expect(page.getByText(/Presence unavailable/)).toBeVisible();
    expect(service.presence.attempts).toBe(4);
    await page.getByRole('button', { name: 'Join room' }).press('Enter');
    await expect(page.getByText('Viewing now · Alex')).toBeVisible();
    await page.getByRole('link', { name: 'Dispatch' }).click();
    await expect.poll(() => service.presence.connections).toBe(0);
  } finally {
    await blair.close();
  }
});

for (const reason of ['expiry', 'revocation']) {
  test(`presence withdraws protected data after ${reason}`, async ({ page, service }) => {
    await enter(page, service.origin + north, 'Alex');
    if (reason === 'expiry') service.expire();
    else service.revoke('north', '42');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      reason === 'expiry' ? 'Sign in' : 'Access denied',
    );
    await expect.poll(() => service.presence.connections).toBe(0);
    expect(service.presence.attempts).toBe(1);
    await expect(page.getByText(/^Viewing now/)).toHaveCount(0);
  });
}
