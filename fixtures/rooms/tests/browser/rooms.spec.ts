import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { test as base, expect, type Page } from '@playwright/test';
import { type Rooms, withRooms } from '../service/rooms';

process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
const test = base.extend<{ rooms: Rooms }>({
  rooms: async ({ baseURL }, use) => {
    await withRooms(use, baseURL);
  },
});
test.use({ trace: 'off' });

const link = '/rooms/quay/2030-06-11';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const slot = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
async function open(page: Page, rooms: Rooms, member: string) {
  await page.goto(rooms.origin + link);
  await button(page, `Sign in as ${member}`).press('Enter');
  await expect(page.getByRole('table', { name: /quay · 2030-06-11/i })).toBeVisible();
}

test('every emitted chunk belongs to the booking product', () => {
  const root = join(import.meta.dirname, '../..');
  const modules = readFileSync(join(root, '.checks/modules.txt'), 'utf8').split('\n');
  expect(
    modules
      .filter(id => id.includes('/src/product/'))
      .map(id => id.split('/src/product/')[1])
      .sort(),
  ).toEqual(['bookings.ts', 'contract.ts', 'router.tsx', 'schedule.tsx', 'theme.css']);
  for (const name of ['intent.ts', 'browser-session.ts', 'request-api.ts', 'session-events.ts']) {
    expect(modules.some(id => id.endsWith(`/platform/${name}`))).toBe(true);
  }
  expect(
    modules.filter(id => /\/tests\/|\/fixtures\/dispatch|\/track-receipt.ts|\/openapi-fetch\//.test(id)),
  ).toEqual([]);
  const dist = join(root, 'dist');
  for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    expect(file.name).toMatch(/^(index\.html|.+\.(js|css))$/);
    if (file.name.endsWith('.js')) expect(modules).toContain(`assets/${file.name}`);
    const body = readFileSync(join(file.parentPath, file.name), 'utf8');
    expect(
      body.match(
        /proofroom|solar drift|dm sans|\.artwork|data:image|dispatch-session|\/workspaces\/|\/auth\/|__Host-rooms|\b(Ira|Mina|Osprey)\b/i,
      ),
      file.name,
    ).toBeNull();
  }
});

test('foreign routes and invalid locations never start a protected read', async ({ page, rooms }) => {
  const calls: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'fetch') calls.push(new URL(request.url()).pathname);
  });
  for (const path of [
    '/',
    '/session',
    '/workspaces/north/orders/42',
    '/rooms/missing/2030-06-11',
    '/rooms/quay/2030-02-31',
  ]) {
    await page.goto(rooms.origin + path);
    await expect(page.getByRole('link', { name: 'See today’s availability' })).toBeVisible();
  }
  expect(calls).toEqual([]);
});

test('one committed reservation despite an interrupted reply and explicit replay', async ({
  page,
  rooms,
}) => {
  const requests: URL[] = [];
  page.on('request', request => requests.push(new URL(request.url())));
  await open(page, rooms, 'Ira');
  rooms.loseNextReply = true;
  await slot(page, 'Tern at 09:00').check();
  await button(page, 'Reserve').click();
  await expect(page.getByRole('status')).toContainText('Outcome unknown');
  await expect(page.getByText(/Reservation confirmed/)).toHaveCount(0);
  expect(rooms.attempts).toHaveLength(1);
  const target = { building: 'quay', date: '2030-06-11', room: 'Tern', time: '09:00' };
  const confirmed = { ...target, member: 'Ira', revision: 1 };
  expect(rooms.records).toEqual([confirmed]);
  await button(page, 'Recover request').click();
  await expect(page.getByText('Your booking · Tern at 09:00 UTC')).toBeVisible();
  expect(rooms.attempts).toEqual(
    [false, true].map(replay => ({ member: 'Ira', input: { ...target, revision: 0 }, status: 200, replay })),
  );
  await page.reload();
  await expect(page.getByText('Your booking · Tern at 09:00 UTC')).toBeVisible();
  expect(rooms.commits).toEqual([confirmed]);
  expect(rooms.attempts).toHaveLength(2);
  expect(
    requests.filter(
      url =>
        url.origin !== rooms.origin ||
        !(
          [link, '/api/membership', '/api/availability', '/api/reservations'].includes(url.pathname) ||
          /^\/assets\/[^/]+\.(js|css)$/.test(url.pathname)
        ),
    ),
  ).toEqual([]);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test('recovering an earlier receipt does not present it as the current booking', async ({
  page,
  context,
  rooms,
}) => {
  await open(page, rooms, 'Ira');
  rooms.loseNextReply = true;
  await slot(page, 'Tern at 09:00').check();
  await button(page, 'Reserve').click();
  await expect(page.getByRole('status')).toContainText('Outcome unknown');

  const other = await context.newPage();
  await other.goto(rooms.origin + link);
  await expect(other.getByText('Your booking · Tern at 09:00 UTC')).toBeVisible();
  await slot(other, 'Heron at 14:00').check();
  await button(other, 'Reschedule').click();
  await expect(other.getByText('Your booking · Heron at 14:00 UTC')).toBeVisible();
  await other.close();

  await button(page, 'Recover request').click();
  await expect(page.getByText('Your booking · Heron at 14:00 UTC')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Original request confirmed.');
  expect(rooms.attempts.map(row => row.replay)).toEqual([false, false, true]);
  expect(rooms.commits).toHaveLength(2);
  expect(rooms.records).toMatchObject([{ member: 'Ira', room: 'Heron', time: '14:00', revision: 2 }]);
});

test('competing member wins the slot, losing member keeps the original and can move', async ({
  page,
  browser,
  rooms,
}) => {
  await open(page, rooms, 'Ira');
  await slot(page, 'Tern at 09:00').check();
  await button(page, 'Reserve').click();
  await expect(page.getByText('Your booking · Tern at 09:00 UTC')).toBeVisible();
  await slot(page, 'Heron at 11:00').check();
  const second = await browser.newContext();
  try {
    const rival = await second.newPage();
    await open(rival, rooms, 'Mina');
    await slot(rival, 'Heron at 11:00').check();
    await button(rival, 'Reserve').click();
    await expect(rival.getByText('Your booking · Heron at 11:00 UTC')).toBeVisible();
    await button(page, 'Reschedule').click();
    await expect(page.getByRole('status')).toContainText('Another member took this slot');
    await expect(page.getByText('Selected · Heron at 11:00 UTC')).toBeVisible();
    await expect(slot(page, 'Heron at 11:00 unavailable')).toBeChecked();
    await expect(page.getByText('Your booking · Tern at 09:00 UTC')).toBeVisible();
    expect(rooms.attempts.map(row => row.status)).toEqual([200, 200, 409]);
    expect(rooms.records).toMatchObject([
      { member: 'Ira', room: 'Tern', time: '09:00', revision: 1 },
      { member: 'Mina', room: 'Heron', time: '11:00', revision: 1 },
    ]);
    await slot(page, 'Osprey at 14:00').check();
    await button(page, 'Reschedule').click();
    await expect(page.getByText('Your booking · Osprey at 14:00 UTC')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Your booking · Osprey at 14:00 UTC')).toBeVisible();
    await expect(slot(page, 'Tern at 09:00')).toBeEnabled();
    await rival.reload();
    await expect(rival.getByText('Your booking · Heron at 11:00 UTC')).toBeVisible();
    expect(rooms.records).toMatchObject([
      { member: 'Ira', room: 'Osprey', time: '14:00', revision: 2 },
      { member: 'Mina', room: 'Heron', time: '11:00', revision: 1 },
    ]);
    expect(rooms.commits).toHaveLength(3);
  } finally {
    await second.close();
  }
});

test('keyboard reaches the last time on a narrow screen, with scoped Back and sign-out', async ({
  page,
  rooms,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await open(page, rooms, 'Mina');
  await button(page, 'Refresh').focus();
  await page.keyboard.press('Tab');
  await expect(slot(page, 'Tern at 09:00')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(slot(page, 'Heron at 16:00')).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Reserve')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toBeFocused();
  await expect(page.getByText('Your booking · Heron at 16:00 UTC')).toBeVisible();
  await page.getByRole('link', { name: /grove/i }).press('Enter');
  await expect(page.getByRole('rowheader', { name: /Elm/ })).toBeVisible();
  await page.getByLabel('Date').fill('2030-06-12');
  await button(page, 'Show day').press('Enter');
  await expect(page).toHaveURL(`${rooms.origin}/rooms/grove/2030-06-12`);
  await page.goBack();
  await expect(page.getByLabel('Date')).toHaveValue('2030-06-11');
  await page.goBack();
  await expect(page.getByText('Your booking · Heron at 16:00 UTC')).toBeVisible();
  await button(page, 'Sign out · Mina').press('Enter');
  await button(page, 'Sign in as Ira').press('Enter');
  await expect(page.getByText('No booking for this day')).toBeVisible();
  await expect(slot(page, 'Heron at 16:00 unavailable')).toBeDisabled();
});

test('retry a failed read without resubmitting a confirmed booking', async ({ page, rooms }) => {
  rooms.failNextRead = true;
  await page.goto(rooms.origin + link);
  await button(page, 'Sign in as Ira').click();
  await expect(page.getByRole('alert')).toContainText('Couldn’t load');
  await button(page, 'Try again').click();
  await slot(page, 'Osprey at 14:00').check();
  rooms.failNextRead = true;
  await button(page, 'Reserve').click();
  await expect(page.getByRole('status')).toContainText('Reservation confirmed');
  await expect(page.getByRole('alert')).toContainText('Couldn’t refresh');
  await expect(page.getByText('No booking for this day')).toHaveCount(0);
  await button(page, 'Refresh').click();
  await expect(page.getByText('Your booking · Osprey at 14:00 UTC')).toBeVisible();
  expect(rooms.attempts).toHaveLength(1);
});
