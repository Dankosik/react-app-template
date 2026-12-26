import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { hold, north, south, test } from './fixture';

test.use({ trace: 'off', viewport: { width: 360, height: 720 } });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a German visit combines a photo, colleague update, seeded report and redacted interruption', async ({
  page,
  browser,
  service,
}) => {
  const marker = randomUUID();
  await page.goto(`${service.origin}${south}?note=${marker}`);
  await page.getByLabel('Language').selectOption('de');
  await button(page, 'Als Alex anmelden').press('Enter');
  await page.getByLabel('Notizentwurf').fill(marker);
  await page.getByRole('checkbox', { name: 'Fehlerberichte bis zum Neuladen senden' }).check();
  await button(page, 'Aufträge beobachten').press('Enter');
  await expect(page.getByText('Auftragsänderungen werden angezeigt.')).toBeVisible();
  await button(page, 'Raum betreten').press('Enter');
  await expect(page.getByText('Jetzt im Raum · Alex', { exact: true })).toBeVisible();
  await button(page, 'Anhänge anzeigen').press('Enter');
  const input = page.getByLabel('Foto vom Einsatzort');
  await expect(input).toBeEnabled();
  const photo = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  await input.setInputFiles({ name: `${marker}.png`, mimeType: 'image/png', buffer: photo });
  await button(page, 'Foto hochladen').press('Enter');
  await expect(page.getByText('Angehängte Fotos · 1')).toBeVisible();
  expect(service.attachments).toHaveLength(1);
  expect(service.attachments[0]?.bytes.equals(photo)).toBe(true);

  const colleague = await browser.newPage();
  try {
    await colleague.goto(service.origin + south);
    await button(colleague, 'Sign in as Blair').click();
    await button(colleague, 'Join room').click();
    await expect(colleague.getByText('Viewing now · Alex, Blair')).toBeVisible();
    await expect(page.getByText('Jetzt im Raum · Alex, Blair')).toBeVisible();
    await button(colleague, 'Edit order').click();
    await colleague.getByLabel('Title').fill('Pumpe prüfen');
    await button(colleague, 'Save changes').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pumpe prüfen');
    expect(service.edits).toHaveLength(1);
    const pending = page.waitForEvent('download');
    await button(page, 'Bericht herunterladen').press('Enter');
    const download = await pending;
    expect(download.suggestedFilename()).toBe('Bericht-Küste-42.txt');
    expect(await readFile(await download.path(), 'utf8')).toBe(
      'Dispatch south/42\nReplace pump seal · Station 12\n',
    );
    service.stream.disconnect();
    await expect.poll(() => service.diagnostics.reports.length).toBe(1);
    const report = service.diagnostics.reports[0];
    expect(report?.body).toEqual({
      category: 'stream-interrupted',
      release: 'dispatch-6',
      reference: expect.stringMatching(/^[\da-f-]{36}$/),
    });
    expect(report?.headers.cookie).toBeUndefined();
    expect(report?.headers.referer).toBeUndefined();
    expect(JSON.stringify(report).includes(marker)).toBe(false);
    await expect.poll(service.stream.active).toEqual(['south']);
    await expect(page.getByText('Auftragsänderungen werden angezeigt.')).toBeVisible();
    expect((await page.getByLabel('Notizentwurf').inputValue()) === marker).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await colleague.close();
  }
});

test('switching scope retires an active transfer and both connections before a failed report', async ({
  page,
  service,
}) => {
  await page.goto(service.origin + north);
  await button(page, 'Sign in as Alex').click();
  await page.getByRole('checkbox', { name: 'Send error reports until reload' }).check();
  await button(page, 'Watch orders').click();
  await expect(page.getByText('Watching for order changes.')).toBeVisible();
  await button(page, 'Join room').click();
  await expect(page.getByText('Viewing now · Alex')).toBeVisible();
  const gate = hold();
  const path = `/api${north}/report`;
  service.nextReply({ path, waitFor: gate.pending });
  const started = page.waitForResponse(service.origin + path);
  const files: string[] = [];
  page.on('download', file => files.push(file.suggestedFilename()));
  await button(page, 'Download report').click();
  const read = await started;
  expect(service.stream.active()).toEqual(['north']);
  expect(service.presence.connections).toBe(1);
  await page.getByRole('link', { name: 'South' }).press('Enter');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Replace pump seal');
  gate.release();
  await expect.poll(() => read.request().failure() !== null).toBe(true);
  await expect.poll(service.stream.active).toEqual([]);
  await expect.poll(() => service.presence.connections).toBe(0);
  service.rename('north', '42', 'Obsolete notification');
  await button(page, 'Watch orders').click();
  await expect(page.getByText('Watching for order changes.')).toBeVisible();
  await button(page, 'Join room').click();
  await expect(page.getByText('Viewing now · Alex')).toBeVisible();
  expect(service.stream.active()).toEqual(['south']);
  expect(service.presence.connections).toBe(1);
  const attempts = service.presence.attempts;
  service.diagnostics.mode = 'reject';
  const rejected = page.waitForResponse(`${service.origin}/api/diagnostics`);
  await expect(button(page, 'Refresh')).toBeEnabled();
  service.nextReply({ path: `/api${south}`, fault: 'forbidden' });
  await button(page, 'Refresh').press('Enter');
  await expect(heading).toHaveText('Access denied');
  expect((await rejected).status()).toBe(503);
  await button(page, 'Check access').press('Enter');
  await expect(heading).toHaveText('Replace pump seal');
  await expect.poll(() => service.presence.connections).toBe(0);
  await expect.poll(service.stream.active).toEqual([]);
  expect(service.diagnostics.reports).toHaveLength(1);
  expect(service.diagnostics.reports[0]?.body).toMatchObject({ category: 'orders-denied' });
  expect(service.presence.attempts).toBe(attempts);
  expect(service.requests.filter(path => path.endsWith('/events'))).toEqual([
    'GET /api/workspaces/north/events',
    'GET /api/workspaces/south/events',
  ]);
  expect(files).toEqual([]);
});
