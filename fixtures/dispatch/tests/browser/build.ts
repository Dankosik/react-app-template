import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';

export function expectDispatch({
  connected = [],
  edit,
  visits,
  recovery,
  table,
  virtual,
}: {
  connected?: string[];
  edit: boolean;
  visits: boolean;
  recovery: boolean;
  table: boolean;
  virtual: boolean;
}) {
  const root = join(import.meta.dirname, '../..');
  const modules = readFileSync(join(root, '.checks/modules.txt'), 'utf8');
  for (const name of ['openapi-fetch', 'browser-session.ts', 'request-api.ts', 'session-events.ts']) {
    expect(modules).toContain(name);
  }
  for (const name of ['@tanstack/react-form', 'form-problems.tsx', '/product/editor.tsx', 'edit-order.ts']) {
    expect(modules.includes(name), name).toBe(edit);
  }
  for (const name of ['/platform/intent.ts', 'track-receipt.ts', 'visits.tsx', 'visit-api.ts']) {
    expect(modules.includes(name), name).toBe(visits);
  }
  expect(modules).not.toContain('/tests/service/');
  expect(modules.includes('/platform/recovery.ts')).toBe(recovery);
  expect(modules).toContain('/product/queue.tsx');
  expect(modules.includes('/product/queue-table.tsx')).toBe(table);
  for (const name of ['/product/queue-virtual.tsx', '@tanstack/react-virtual', '@tanstack/virtual-core']) {
    expect(modules.includes(name), name).toBe(virtual);
  }
  const dist = join(root, 'dist');
  let styles = '';
  let scripts = '';
  for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    expect(file.name).toMatch(/^(index\.html|.+\.(js|css))$/);
    const body = readFileSync(join(file.parentPath, file.name), 'utf8');
    expect(body, file.name).not.toMatch(
      /__Host-dispatch|Check dock lights|Replace pump seal|Inspect mooring lines/,
    );
    if (file.name.endsWith('.css')) styles += body;
    if (file.name.endsWith('.js')) {
      expect(modules).toContain(file.name);
      scripts += body;
    }
  }
  expect(styles.includes('.order-editor')).toBe(edit);
  expect(styles.includes('.site-visits')).toBe(visits);
  expect(scripts.includes('If-Match')).toBe(edit);
  expect(scripts.includes('Idempotency-Key')).toBe(visits);
  expect(scripts.includes('Discard and reload queue')).toBe(recovery);
  expect(styles.includes('.queue-table')).toBe(table);
  expect(scripts.includes('Review selected orders')).toBe(table);
  expect(styles.includes('.queue-virtual')).toBe(virtual);
  expect(scripts.includes('Tab through orders')).toBe(virtual);
  for (const [feature, platform, marker] of [
    ['locale', 'catalog', 'dispatch.locale'],
    ['upload', 'upload', 'X-Upload-ID'],
    ['download', 'download', 'report-42.txt'],
    ['stream', 'event-stream', 'orders-changed'],
    ['presence', 'presence', '/api/presence'],
    ['diagnostics', 'diagnostics', '/api/diagnostics'],
  ] as const) {
    const enabled = connected.includes(feature);
    expect(modules.includes(`/platform/${platform}.ts`), feature).toBe(enabled);
    expect(scripts.includes(marker), feature).toBe(enabled);
    if (feature !== 'locale') expect(modules.includes(`/product/${feature}.tsx`), feature).toBe(enabled);
  }
  const localized = connected.includes('locale');
  for (const part of ['/product/de.ts', 'i18next']) expect(modules.includes(part), part).toBe(localized);
  expect(styles.includes('.language')).toBe(localized);
  expect(scripts.includes('Arbeitsaufträge')).toBe(localized);
}
