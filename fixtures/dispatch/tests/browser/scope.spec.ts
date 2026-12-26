import { expect } from '@playwright/test';
import { deliverLate, hold, north, south, test } from './fixture';

test.use({ trace: 'off' });

test('a failed refresh leaves the authorized order and draft usable', async ({ page, service }) => {
  await page.goto(service.origin + north);
  await page.getByRole('button', { name: 'Sign in as Alex' }).click();
  const draft = page.getByLabel('Draft note');
  await draft.fill('Look again');
  service.nextReply({ path: `/api${north}`, fault: 'problem' });
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('alert')).toHaveText('Couldn’t refresh the work order.');
  await expect(page.getByRole('heading')).toHaveText('Check dock lights');
  await expect(draft).toHaveValue('Look again');
  service.rename('north', '42', 'Inspect lights');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading')).toHaveText('Inspect lights');
  await expect(draft).toHaveValue('Look again');
});

test('a confirmed empty workspace and a missing order have distinct messages', async ({ page, service }) => {
  service.revoke('south', '42');
  await page.goto(`${service.origin}/workspaces/south/orders/43`);
  await page.getByRole('button', { name: 'Sign in as Alex' }).click();
  await expect(page.getByRole('alert')).toHaveText('Work order not found.');
  await expect(page.getByText('No orders in this workspace.')).toBeVisible();
});

for (const destination of ['Back to North', 'Blair in South'] as const) {
  test(`an old North body cannot replace ${destination}`, async ({ page, service }) => {
    await deliverLate(page, north);
    const heading = page.getByRole('heading');
    await page.goto(service.origin + north);
    await page.getByRole('button', { name: 'Sign in as Alex' }).click();
    await expect(heading).toHaveText('Check dock lights');
    const gate = hold();
    const path = `/api${north}`;
    service.rename('north', '42', 'Obsolete revision');
    service.nextReply({ path, waitFor: gate.pending });
    const held = page.waitForResponse(service.origin + path);
    await page.getByRole('button', { name: 'Refresh' }).click();
    const old = await held;
    expect(old.status()).toBe(200);
    expect(service.decisions.filter(d => d.path === path).at(-1)).toEqual({
      path,
      principal: 'alex',
      status: 200,
    });
    await page.getByRole('link', { name: 'South' }).click();
    await expect(heading).toHaveText('Replace pump seal');
    const leaked = await page.evaluateHandle(() => {
      const stale: string[] = [];
      new MutationObserver(() => {
        if (/Check dock lights|Obsolete revision/.test(document.body.textContent))
          stale.push(location.pathname);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
      return stale;
    });
    if (destination === 'Back to North') {
      service.rename('north', '42', 'Inspect dock ladder');
      await page.goBack();
      await expect(heading).toHaveText('Inspect dock ladder');
    } else {
      await page.getByRole('button', { name: 'Sign out' }).click();
      await page.getByRole('button', { name: 'Sign in as Blair' }).click();
      await expect(heading).toHaveText('Replace pump seal');
      expect(service.decisions).toContainEqual({ path: `/api${south}`, principal: 'blair', status: 200 });
    }
    gate.release();
    expect(await old.json()).toMatchObject({ title: 'Obsolete revision' });
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    await expect(heading).toHaveText(
      destination === 'Back to North' ? 'Inspect dock ladder' : 'Replace pump seal',
    );
    if (destination === 'Blair in South') {
      await page.goBack();
      await expect(heading).toHaveText('Access denied');
      expect(service.decisions.filter(d => d.path === path).at(-1)).toEqual({
        path,
        principal: 'blair',
        status: 403,
      });
    }
    expect(await leaked.jsonValue()).toEqual([]);
    if (destination === 'Blair in South') {
      await page.reload();
      await expect(heading).toHaveText('Access denied');
    }
  });
}
