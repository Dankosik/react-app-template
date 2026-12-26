import { basename, resolve } from 'node:path';
import { expect } from '@playwright/test';
import { expectDispatch } from './build';
import { north, test } from './fixture';

test.use({ trace: 'off' });

test('only the selected integration ships, and ordinary recovery works without the others', async ({
  page,
  service,
}) => {
  const variant = basename(resolve(import.meta.dirname, '../..')).slice('dispatch-'.length);
  expectDispatch({
    edit: true,
    visits: true,
    recovery: true,
    table: true,
    virtual: true,
    connected: [variant],
  });
  const sockets: string[] = [];
  const requests: string[] = [];
  page.on('websocket', socket => sockets.push(socket.url()));
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await page.goto(service.origin + north);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check dock lights');
  for (const [feature, name] of [
    ['upload', 'Show attachments'],
    ['download', 'Download report'],
    ['stream', 'Watch orders'],
    ['presence', 'Join room'],
    ['diagnostics', 'Send error reports until reload'],
    ['locale', 'Language'],
  ] as const) {
    const role = feature === 'locale' ? 'combobox' : feature === 'diagnostics' ? 'checkbox' : 'button';
    await expect(page.getByRole(role, { name, exact: true })).toHaveCount(Number(feature === variant));
  }
  const path = `/api${north}`;
  await expect(page.getByRole('button', { name: 'Refresh' })).toBeEnabled();
  service.nextReply({ path, fault: 'problem' });
  await page.getByRole('button', { name: 'Refresh' }).press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Couldn’t refresh the work order.');
  service.rename('north', '42', 'Reviewed by operator');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reviewed by operator');
  await page.getByRole('button', { name: 'Sign out' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  expect(sockets).toEqual([]);
  expect(
    requests.filter(path => /\/(attachments|report|events|diagnostics|presence)$|\/assets\/de-/.test(path)),
  ).toEqual([]);
  expect(
    await page.evaluate(async () => [
      localStorage.length,
      sessionStorage.length,
      (await indexedDB.databases()).length,
      (await caches.keys()).length,
    ]),
  ).toEqual([0, 0, 0, 0]);
});
