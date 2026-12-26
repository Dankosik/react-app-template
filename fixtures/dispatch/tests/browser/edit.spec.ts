import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import type { Dispatch } from '../service/dispatch';
import { hold, north, south, test } from './fixture';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const title = (page: Page) => page.getByRole('textbox', { name: 'Title', exact: true });
const row = (page: Page, number: number) => page.getByRole('group', { name: `Contact window ${number}` });
const save = (page: Page) => button(page, 'Save changes').press('Enter');
const writes = (service: Dispatch) => service.requests.filter(request => request.startsWith('PUT '));

async function open(page: Page, service: Dispatch, path = north) {
  await page.goto(service.origin + path);
  await button(page, 'Sign in as Alex').press('Enter');
  await button(page, 'Edit order').press('Enter');
  await expect(title(page)).toBeFocused();
}

test('narrow keyboard edit preserves field identity through reordering, rejection and reload', async ({
  page,
  service,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, service);
  await title(page).fill('Inspect lamps');
  await page.keyboard.press('Tab');
  const priority = page.getByRole('combobox', { name: 'Priority' });
  await expect(priority).toBeFocused();
  await priority.press('u');
  await expect(priority).toHaveValue('urgent');
  await button(page, 'Add window').press('Enter');
  const second = row(page, 2);
  await expect(second.getByLabel('Start')).toBeFocused();
  await save(page);
  await expect(second.getByLabel('Start')).toHaveAccessibleDescription('Enter a start time.');
  await expect(second.getByLabel('End')).toHaveAttribute('aria-invalid', 'true');
  expect(writes(service)).toHaveLength(0);
  await second.getByLabel('Start').fill('07:30');
  await expect(second.getByLabel('End')).toHaveAccessibleDescription('Choose a time after the start.');
  await second.getByLabel('End').fill('08:45');
  await second.getByRole('button', { name: 'Move up' }).press('Enter');
  const first = row(page, 1);
  await expect(first.getByLabel('Start')).toBeFocused();
  await expect(first.getByLabel('Start')).toHaveValue('07:30');
  await expect(second.getByLabel('Start')).toHaveValue('09:00');
  await button(page, 'Add window').press('Enter');
  await row(page, 3).getByRole('button', { name: 'Remove' }).press('Enter');
  await expect(second.getByLabel('Start')).toBeFocused();
  await expect(row(page, 3)).toHaveCount(0);
  const rejection = page.waitForResponse(response => response.request().method() === 'PUT');
  await save(page);
  expect((await rejection).status()).toBe(422);
  await expect(first.getByLabel('Start')).toBeFocused();
  await expect(first.getByLabel('Start')).toHaveAccessibleDescription('Start at or after 08:00.');
  await expect(first.getByLabel('Start')).toBeInViewport();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await first.getByRole('button', { name: 'Move down' }).press('Enter');
  await expect(second.getByLabel('Start')).toHaveAccessibleDescription('Start at or after 08:00.');
  await expect(first.getByLabel('Start')).not.toHaveAttribute('aria-invalid');
  await expect(title(page)).toHaveValue('Inspect lamps');
  await expect(priority).toHaveValue('urgent');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await second.getByLabel('Start').fill('08:15');
  service.nextReply({ method: 'PUT', fault: 'unknownField' });
  await save(page);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('rejected another field');
  await expect(alert).toBeFocused();
  expect(service.edits).toHaveLength(0);
  await save(page);
  await expect(page.getByText('Order saved.')).toBeVisible();
  await expect(button(page, 'Edit order')).toBeFocused();
  expect(service.edits).toHaveLength(1);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspect lamps');
  await button(page, 'Edit order').click();
  await expect(priority).toHaveValue('urgent');
  await expect(first.getByLabel('Start')).toHaveValue('09:00');
  await expect(second.getByLabel('Start')).toHaveValue('08:15');
  await expect(second.getByLabel('End')).toHaveValue('08:45');
});

test.describe('mobile editor', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 640 } });

  test('tap to correct a rejected window and confirm one save', async ({ page, service }) => {
    await page.goto(service.origin + north);
    await button(page, 'Sign in as Alex').tap();
    await button(page, 'Edit order').tap();
    const start = row(page, 1).getByLabel('Start');
    const submit = button(page, 'Save changes');
    await start.tap();
    await start.fill('07:30');
    const rejection = page.waitForResponse(response => response.request().method() === 'PUT');
    await submit.tap();
    expect((await rejection).status()).toBe(422);
    await expect(start).toHaveAccessibleDescription('Start at or after 08:00.');
    await expect(start).toBeFocused();
    await expect(start).toBeInViewport();
    await expect(start).toHaveValue('07:30');
    expect(writes(service)).toHaveLength(1);
    expect(service.edits).toHaveLength(0);

    await start.tap();
    await start.fill('08:15');
    await expect(start).not.toHaveAttribute('aria-invalid');
    await submit.tap();
    await expect(page.getByText('Order saved.')).toBeVisible();
    await expect(button(page, 'Edit order')).toBeFocused();
    expect(writes(service)).toHaveLength(2);
    expect(service.edits.map(edit => edit.windows[0]?.start)).toEqual(['08:15']);
  });
});

test('Escape and Cancel confirm dirty discard and return focus', async ({ page, service }) => {
  await open(page, service);
  const trigger = button(page, 'Edit order');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await title(page).fill('Draft');
  page.once('dialog', dialog => dialog.dismiss());
  await page.keyboard.press('Escape');
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toHaveValue('Draft');
  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Cancel').press('Enter');
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await expect(title(page)).toHaveValue('Check dock lights');
  expect(writes(service)).toHaveLength(0);
});

test('two independent sessions resolve a stale precondition with an explicit replacement', async ({
  page,
  browser,
  service,
}) => {
  const other = await browser.newPage();
  try {
    await open(page, service);
    await open(other, service);
    await title(page).fill('Review bulbs');
    await title(other).fill('Audit wiring');
    await save(other);
    await expect(other.getByText('Order saved.')).toBeVisible();
    await button(page, 'Refresh').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Audit wiring');
    await expect(title(page)).toHaveValue('Review bulbs');
    const stale = page.waitForResponse(response => response.request().method() === 'PUT');
    await save(page);
    const reply = await stale;
    expect(reply.status()).toBe(412);
    expect(reply.request().headers()['if-match']).toBe('"1"');
    await expect(page.getByText('Audit wiring · normal')).toBeVisible();
    await expect(title(page)).toHaveValue('Review bulbs');
    expect(service.edits.map(edit => edit.version)).toEqual([2]);
    const replacement = page.waitForRequest(request => request.method() === 'PUT');
    await button(page, 'Replace version 2 with my draft').press('Enter');
    expect((await replacement).headers()['if-match']).toBe('"2"');
    await expect(page.getByText('Order saved.')).toBeVisible();
    expect(service.edits.map(edit => [edit.title, edit.version])).toEqual([
      ['Audit wiring', 2],
      ['Review bulbs', 3],
    ]);
  } finally {
    await other.close();
  }
});

test('discard after a conflict keeps the other edit', async ({ page, service }) => {
  await open(page, service);
  await title(page).fill('Draft');
  service.rename('north', '42', 'Latest');
  await save(page);
  await expect(page.getByText('Latest · normal')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Discard draft').click();
  await expect(button(page, 'Edit order')).toBeFocused();
  await button(page, 'Edit order').click();
  await expect(title(page)).toHaveValue('Latest');
  expect(writes(service)).toHaveLength(1);
  expect(service.edits).toHaveLength(0);
});

for (const status of [200, 422]) {
  test(`late ${status} cannot claim a reopened editor`, async ({ page, service }) => {
    await open(page, service);
    await title(page).fill('First attempt');
    const gate = hold();
    service.nextReply({
      method: 'PUT',
      waitFor: gate.pending,
      ...(status === 422 && { fault: 'unknownField' }),
    });
    const response = page.waitForResponse(response => response.request().method() === 'PUT');
    await save(page);
    const held = await response;
    expect(held.status()).toBe(status);
    await expect(title(page)).toBeDisabled();
    page.once('dialog', dialog => dialog.accept());
    await page.keyboard.press('Escape');
    await button(page, 'Edit order').click();
    await title(page).fill('Independent');
    gate.release();
    await held.finished();
    if (status === 200) await expect(page.getByRole('heading', { level: 1 })).toHaveText('First attempt');
    else {
      await button(page, 'Refresh').click();
      await expect(button(page, 'Refresh')).toBeEnabled();
    }
    await expect(title(page)).toHaveValue('Independent');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(button(page, 'Save changes')).toBeEnabled();
    expect(writes(service)).toHaveLength(1);
  });
}

test('a late v2 confirmation cannot replace v3 when its refresh fails', async ({ page, service }) => {
  await open(page, service);
  const heading = page.getByRole('heading', { level: 1 });
  const path = `/api${north}`;
  const gate = hold();
  service.nextReply({ method: 'PUT', path, waitFor: gate.pending });
  await title(page).fill('Inspect lamps');
  const first = page.waitForResponse(response => response.request().method() === 'PUT');
  await save(page);
  const held = await first;
  expect(held.status()).toBe(200);
  page.once('dialog', dialog => dialog.accept());
  await page.keyboard.press('Escape');

  await button(page, 'Refresh').click();
  await expect(heading).toHaveText('Inspect lamps');
  await button(page, 'Edit order').click();
  await expect(page.getByRole('heading', { name: 'Edit order · Version 2' })).toBeVisible();
  await title(page).fill('Replace lamps');
  const refreshed = page.waitForResponse(
    response => response.request().method() === 'GET' && response.url() === service.origin + path,
  );
  await save(page);
  await expect(page.getByText('Order saved.')).toBeVisible();
  expect(await (await refreshed).json()).toMatchObject({ version: 3, title: 'Replace lamps' });
  await expect(button(page, 'Refresh')).toBeEnabled();
  await expect(heading).toHaveText('Replace lamps');

  service.nextReply({ method: 'GET', path, fault: 'problem' });
  gate.release();
  expect(await held.json()).toMatchObject({ version: 2, title: 'Inspect lamps' });
  await expect(page.getByRole('alert')).toContainText('Couldn’t refresh the work order.');
  await expect(heading).toHaveText('Replace lamps');

  await expect(button(page, 'Try again')).toBeEnabled();
  const retry = page.waitForResponse(service.origin + path);
  await button(page, 'Try again').press('Enter');
  expect((await retry).request().method()).toBe('GET');
  await expect(button(page, 'Refresh')).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(heading).toHaveText('Replace lamps');
  expect(service.edits.map(edit => edit.version)).toEqual([2, 3]);
  expect(writes(service)).toHaveLength(2);
});

for (const destination of ['same visit', 'new workspace', 'new account']) {
  test(`a late denial withdraws only the original scope · ${destination}`, async ({ page, service }) => {
    await open(page, service, destination === 'new account' ? south : north);
    await title(page).fill('First draft');
    const gate = hold();
    service.nextReply({ method: 'PUT', fault: 'forbidden', waitFor: gate.pending });
    const response = page.waitForResponse(response => response.request().method() === 'PUT');
    await save(page);
    const held = await response;
    expect(held.status()).toBe(403);
    page.once('dialog', dialog => dialog.accept());
    await page.keyboard.press('Escape');
    if (destination === 'new workspace') {
      await page.getByRole('link', { name: 'South' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Replace pump seal');
    } else if (destination === 'new account') {
      await button(page, 'Sign out').click();
      await button(page, 'Sign in as Blair').click();
      await expect(page.getByText('Blair / south / Work order 42')).toBeVisible();
    }
    await button(page, 'Edit order').click();
    await title(page).fill('Second draft');
    gate.release();
    expect(await held.json()).toMatchObject({ status: 403, code: 'forbidden' });
    if (destination === 'same visit') {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Access denied');
      await button(page, 'Check access').click();
      await button(page, 'Edit order').click();
      await expect(title(page)).toHaveValue('Check dock lights');
    } else {
      await button(page, 'Refresh').click();
      await expect(button(page, 'Refresh')).toBeEnabled();
      await expect(title(page)).toHaveValue('Second draft');
      if (destination === 'new account')
        expect(service.decisions.filter(d => d.path === `/api${south}`).at(-1)).toMatchObject({
          principal: 'blair',
          status: 200,
        });
    }
    expect(writes(service)).toHaveLength(1);
    expect(service.edits).toHaveLength(0);
  });
}

test('a failed refresh after confirmation retries only the read', async ({ page, service }) => {
  await open(page, service);
  await title(page).fill('Saved order');
  service.nextReply({ method: 'GET', path: `/api${north}`, fault: 'problem' });
  await save(page);
  await expect(page.getByText('Order saved.')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Couldn’t refresh');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved order');
  await expect(button(page, 'Try again')).toBeEnabled();
  await button(page, 'Try again').press('Enter');
  await expect(button(page, 'Refresh')).toBeEnabled();
  expect(writes(service)).toHaveLength(1);
  expect(service.edits).toHaveLength(1);
});

for (const fault of ['dropBefore', 'dropAfter', 'invalid'] as const) {
  test(`an unconfirmed edit (${fault}) offers a read without resubmitting`, async ({ page, service }) => {
    await open(page, service);
    await title(page).fill('Proposed order');
    service.nextReply({ method: 'PUT', fault });
    await save(page);
    await expect(page.getByRole('alert')).toContainText('Save unconfirmed');
    await expect(button(page, 'Save changes')).toHaveCount(0);
    await button(page, 'Check latest order').click();
    const current = fault === 'dropBefore' ? 'Check dock lights' : 'Proposed order';
    await expect(page.getByText(`${current} · normal`)).toBeVisible();
    if (fault === 'dropBefore') {
      await expect(button(page, 'Replace version 1 with my draft')).toBeVisible();
    } else {
      await expect(page.getByText(/current values match/)).toBeVisible();
      await expect(page.getByRole('button', { name: /Replace version/ })).toHaveCount(0);
    }
    await expect(page.getByText('Order saved.')).toHaveCount(0);
    await expect(title(page)).toHaveValue('Proposed order');
    expect(writes(service)).toHaveLength(1);
    expect(service.edits).toHaveLength(fault === 'dropBefore' ? 0 : 1);
  });
}

test('expiry restores the draft only to the same authorized principal and never resubmits', async ({
  page,
  service,
}) => {
  await open(page, service, south);
  await title(page).fill('Private draft');
  await row(page, 1).getByLabel('Start').fill('08:45');
  service.expire();
  await save(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  await expect(title(page)).toHaveCount(0);
  await button(page, 'Sign in as Alex').click();
  await expect(title(page)).toHaveValue('Private draft');
  await expect(row(page, 1).getByLabel('Start')).toHaveValue('08:45');
  await expect(button(page, 'Save changes')).toBeEnabled();
  service.expire();
  await button(page, 'Refresh').click();
  await button(page, 'Sign in as Blair').click();
  await button(page, 'Edit order').click();
  await expect(title(page)).toHaveValue('Replace pump seal');
  await expect(row(page, 1).getByLabel('Start')).toHaveValue('09:00');
  expect(writes(service)).toHaveLength(1);
  expect(service.edits).toHaveLength(0);
});
