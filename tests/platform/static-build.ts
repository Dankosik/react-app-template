import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';

export function expectStaticBuild() {
  const root = join(import.meta.dirname, '../..');
  const modules = readFileSync(join(root, '.checks/modules.txt'), 'utf8').split('\n');
  expect(modules.some(id => id.endsWith('/src/main.tsx'))).toBe(true);
  const serviceModules =
    /\/node_modules\/(openapi-fetch|@tanstack\/react-form)\/|\/src\/platform\/(request-api|browser-session|session-events|intent|track-receipt|form-problems)\.tsx?/;
  expect(modules.filter(id => serviceModules.test(id))).toEqual([]);
  const optional =
    /\/node_modules\/i18next\/|\/src\/platform\/(catalog|upload|download|event-stream|presence|diagnostics|recovery)\.ts/;
  expect(modules.filter(id => optional.test(id))).toEqual([]);
  const queue =
    /\/node_modules\/@tanstack\/(react-virtual|virtual-core)\/|\/src\/product\/queue-virtual\.tsx/;
  expect(modules.filter(id => queue.test(id))).toEqual([]);
  const dist = join(root, 'dist');
  for (const file of readdirSync(dist, { recursive: true, encoding: 'utf8' })) {
    if (file.endsWith('.js')) expect(modules).toContain(file);
    if (!/\.(html|js|css|json|svg)$/.test(file)) continue;
    const body = readFileSync(join(dist, file), 'utf8');
    expect(body.match(/\/(auth|api)\//)?.[0], file).toBeUndefined();
    expect(
      body.match(/dispatch\.locale|\.language\s*\{|orders-changed|report-42\.txt|X-Upload-ID/)?.[0],
      file,
    ).toBeUndefined();
  }
}
