import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { expectStaticBuild } from '../platform/static-build';

test('the counter build omits API and session code', expectStaticBuild);

test('the entire counter build is free of sample assets, styles and review code', () => {
  const dist = join(import.meta.dirname, '../../dist');
  for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    expect(file.name).toMatch(/^(index\.html|.+\.(js|css))$/);
    const body = readFileSync(join(file.parentPath, file.name), 'utf8');
    expect(body, file.name).not.toMatch(/proofroom|solar drift|dm sans|\.artwork|data:image\/svg/i);
  }
});
