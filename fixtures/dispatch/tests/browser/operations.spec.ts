import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { hold, south, test } from './fixture';

test.use({ trace: 'off' });

test('checking a conflicting order leaves an outstanding receipt read alone', async ({ page, service }) => {
  await page.goto(service.origin + south);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Sign in as Alex').click();
  await button('Edit order').click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Adjust pump');
  service.rename('south', '42', 'Inspect pump bearings');
  const gate = hold();
  service.nextReply({ method: 'GET', beforeRead: gate.pending });
  await button('Request visit').click();
  await expect
    .poll(() => service.requests.filter(r => r.startsWith(`GET /api${south}/visits/`)))
    .toHaveLength(1);
  const [visit] = service.visits;
  if (!visit) throw new Error('Expected an accepted visit');
  await button('Save changes').click();
  await expect(button('Replace version 2 with my draft')).toBeVisible();
  service.settle(visit.receipt, 'scheduled');
  gate.release();
  await expect(page.getByText('Visit scheduled.')).toBeVisible();
  expect(service.edits).toHaveLength(0);
  expect(service.visitKeys).toHaveLength(1);
});

for (const account of ['Alex', 'Blair']) {
  test(`an expired edit and an uncertain visit stay with their owner on sign-in as ${account}`, async ({
    page,
    service,
  }) => {
    const marker = randomUUID();
    const writes: string[] = [];
    page.on('request', request => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith('/api/') && request.method() !== 'GET') {
        writes.push(`${request.method()} ${pathname}`);
      }
    });
    await page.goto(service.origin + south);
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Sign in as Alex').click();
    await button('Edit order').click();
    const title = page.getByRole('textbox', { name: 'Title' });
    const note = page.getByLabel('Site visit instructions');
    await title.fill(`Draft ${marker}`);
    await note.fill(`Visit ${marker}`);
    const path = `/api${south}`;
    service.nextReply({ method: 'POST', path: `${path}/visits`, fault: 'dropAfter' });
    await button('Request visit').click();
    await expect(button('Recover request')).toBeVisible();
    const [visit] = service.visits;
    if (!visit) throw new Error('Expected an accepted visit');
    service.expire();
    await button('Save changes').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
    await expect(title).toHaveCount(0);
    await expect(note).toHaveCount(0);
    expect(
      await page.evaluate(
        token => JSON.stringify([location.href, history.state, localStorage, sessionStorage]).includes(token),
        marker,
      ),
    ).toBe(false);
    await button(`Sign in as ${account}`).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Replace pump seal');
    expect(writes).toEqual([`POST ${path}/visits`, `PUT ${path}`]);
    expect(service.edits).toHaveLength(0);
    if (account === 'Blair') {
      await expect(button('Recover request')).toHaveCount(0);
      await expect(note).toHaveValue('');
      await button('Edit order').click();
      await expect(title).toHaveValue('Replace pump seal');
    } else {
      expect((await title.inputValue()) === `Draft ${marker}`).toBe(true);
      expect((await note.inputValue()) === `Visit ${marker}`).toBe(true);
      service.settle(visit.receipt, 'scheduled');
      await button('Recover request').click();
      await expect(page.getByText('Visit scheduled.')).toBeVisible();
      await button('Save changes').click();
      await expect(page.getByText('Order saved.')).toBeVisible();
      expect(service.edits).toHaveLength(1);
      expect(writes).toEqual([`POST ${path}/visits`, `PUT ${path}`, `POST ${path}/visits`, `PUT ${path}`]);
      expect(service.visitKeys).toEqual([visit.key, visit.key]);
    }
    expect(service.visits).toHaveLength(1);
  });
}
