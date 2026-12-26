import { expect } from '@playwright/test';
import { hold, north, test } from './fixture';

test.use({ viewport: { width: 320, height: 640 }, timezoneId: 'America/New_York' });

const queue = '/workspaces/north/orders?prefix=42&view=table';
const catalog = /\/assets\/de-[^/]+\.js$/;

test('changing languages preserves filter drafts, selection, the applied URL and the active query', async ({
  page,
  service,
}) => {
  const catalogs: string[] = [];
  page.on('request', request => {
    if (catalog.test(request.url())) catalogs.push(request.url());
  });
  await page.goto(service.origin + queue);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  await expect(page.locator('#queue-results')).toHaveText('1 matching order · Page 1 of 1');
  await page.getByLabel('Select order 42').press('Space');
  await page.getByLabel('Order number prefix').fill('10');
  expect(catalogs).toEqual([]);
  await page.getByRole('combobox', { name: 'Language' }).press('d');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page).toHaveTitle('Arbeitsaufträge · Dispatch');
  await expect(page.getByLabel('Auftrag auswählen · 42')).toBeChecked();
  await expect(page.locator('#queue-results')).toHaveText('1 passender Auftrag · Seite 1 von 1');
  await expect(page.getByLabel('Anfang der Auftragsnummer')).toHaveValue('10');
  await expect(page).toHaveURL(service.origin + queue);
  expect(service.requests.filter(path => path === 'GET /api/workspaces/north/orders')).toHaveLength(1);
  await page.getByRole('button', { name: 'Filter anwenden' }).press('Enter');
  await expect(page.locator('#queue-results')).toHaveText('100 passende Aufträge · Seite 1 von 4');
  await expect(page.getByRole('button', { name: 'Nach Priorität sortieren' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(catalogs).toHaveLength(1);
  await page.reload();
  await expect(page.locator('#queue-results')).toHaveText('100 passende Aufträge · Seite 1 von 4');
  await expect(page.getByRole('combobox', { name: 'Sprache' })).toHaveValue('de');
  await page.goBack();
  await expect(page.locator('#queue-results')).toHaveText('1 passender Auftrag · Seite 1 von 1');
});

test('pagination follows the language on a later page and after recovery', async ({ page, service }) => {
  const url = `${service.origin}/workspaces/north/orders?page=42`;
  await page.goto(url);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  const status = page.getByRole('status').and(page.locator('#queue-results'));
  await expect(status).toHaveText('Page 42 is no longer available. 1,001 matching orders.');
  await page.getByLabel('Language').selectOption('de');
  await expect(status).toHaveText('Seite 42 ist nicht mehr verfügbar. 1.001 passende Aufträge.');
  await page.getByRole('button', { name: 'Zur Seite 41' }).press('Enter');
  await expect(status).toHaveText('1.001 passende Aufträge · Seite 41 von 41');
  await page.getByRole('button', { name: 'Vorherige Seite' }).press('Enter');
  await expect(status).toHaveText('1.001 passende Aufträge · Seite 40 von 41');
  await page.getByLabel('Sprache').selectOption('en');
  await expect(status).toHaveText('1,001 matching orders · Page 40 of 41');
  expect(service.requests.filter(path => path === 'GET /api/workspaces/north/orders')).toHaveLength(3);
});

test('translate existing client and service errors without changing the order, draft or PUT values', async ({
  page,
  service,
}) => {
  await page.goto(service.origin + north);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  await page.getByLabel('Draft note').fill('Tab draft');
  await page.getByRole('button', { name: 'Edit order' }).press('Enter');
  await expect(page.getByText(/Example fee/)).toContainText('€1,234.56');
  await expect(page.locator('time')).toContainText('February 1, 2030');
  await page.getByLabel('Title').fill('');
  await page.getByLabel('Priority').selectOption('urgent');
  await page.getByLabel('Start').fill('07:30');
  await page.getByRole('button', { name: 'Save changes' }).press('Enter');
  await expect(page.getByLabel('Title')).toHaveAccessibleDescription('Enter a title.');
  await page.getByLabel('Language').selectOption('de');
  const form = page.getByRole('form', { name: 'Arbeitsauftrag bearbeiten' });
  await expect(form.getByLabel('Titel')).toHaveAccessibleDescription('Geben Sie einen Titel ein.');
  await expect(form.getByLabel('Priorität')).toHaveValue('urgent');
  await expect(form.getByLabel('Beginn')).toHaveValue('07:30');
  await expect(page.getByLabel('Notizentwurf')).toHaveValue('Tab draft');
  await expect(page.getByText('Aufträge im Arbeitsbereich · 1.001')).toBeVisible();
  await expect(form.getByText(/Beispielgebühr/)).toContainText('1.234,56 €');
  await expect(form.locator('time')).toHaveText(/1\. Februar 2030.*00:30/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(service.requests.filter(path => path === `GET /api${north}`)).toHaveLength(1);
  await form.getByLabel('Titel').fill('Lampen prüfen');
  const rejection = page.waitForResponse(response => response.request().method() === 'PUT');
  await form.getByRole('button', { name: 'Änderungen speichern' }).press('Enter');
  expect((await rejection).status()).toBe(422);
  await expect(form.getByLabel('Beginn')).toHaveAccessibleDescription(
    'Wählen Sie einen Beginn ab 08:00 Uhr.',
  );
  await expect(form.getByLabel('Beginn')).toBeFocused();
  await page.getByLabel('Sprache').selectOption('en');
  await expect(page.getByLabel('Start')).toHaveAccessibleDescription('Start at or after 08:00.');
  await page.getByLabel('Language').selectOption('de');
  await form.getByLabel('Beginn').fill('08:15');
  const saved = page.waitForRequest(request => request.method() === 'PUT');
  await form.getByRole('button', { name: 'Änderungen speichern' }).press('Enter');
  await expect(page.getByText('Auftrag gespeichert.')).toBeVisible();
  const request = await saved;
  expect(request.url()).toBe(`${service.origin}/api${north}`);
  expect(request.headers()['if-match']).toBe('"1"');
  const edit = {
    title: 'Lampen prüfen',
    priority: 'urgent',
    windows: [{ id: 'first', start: '08:15', end: '10:00' }],
  };
  expect(request.postDataJSON()).toEqual(edit);
  expect(service.edits).toMatchObject([{ ...edit, number: '42', workspace: 'north', version: 2 }]);
});

test('ignore unsupported preferences and keep the page usable when the German catalog fails', async ({
  page,
  service,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('dispatch.locale', '../../bad'));
  await page.goto(service.origin + queue);
  await page.getByRole('button', { name: 'Sign in as Alex' }).press('Enter');
  const input = page.getByLabel('Order number prefix');
  await input.fill('17');
  await page.route(catalog, route => route.abort());
  await page.getByLabel('Language').selectOption('de');
  await expect(page.getByRole('alert')).toContainText('Couldn’t load German. Using English.');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByLabel('Language')).toHaveValue('en');
  expect(await page.evaluate(() => sessionStorage.getItem('dispatch.locale'))).toBeNull();
  await expect(page).toHaveURL(service.origin + queue);
  await expect(input).toHaveValue('17');
  await page.getByRole('link', { name: 'Open order 42' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Edit order' })).toBeEnabled();
});

test('a late catalog cannot override the latest language selection', async ({ page, service }) => {
  const gate = hold();
  await page.route(catalog, async route => {
    await gate.pending;
    await route.continue();
  });
  await page.goto(service.origin);
  await page.getByLabel('Language').selectOption('de');
  await expect(page.getByRole('status')).toHaveText('Loading German…');
  await page.getByLabel('Language').selectOption('en');
  const response = page.waitForResponse(catalog);
  gate.release();
  await (await response).finished();
  await page.getByRole('link', { name: 'Open North queue' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Sign in as Alex' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.evaluate(() => sessionStorage.getItem('dispatch.locale'))).toBeNull();
});
