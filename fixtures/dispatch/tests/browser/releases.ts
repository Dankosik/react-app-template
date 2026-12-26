import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
} from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { expect } from '@playwright/test';
import { withDispatch } from '../service/dispatch';
import { test as base } from './fixture';

const root = join(import.meta.dirname, '../..');
export const builds = { A: join(root, 'dist'), B: join(root, '.checks/release-b/dist') };
type Release = keyof typeof builds;

function deployment(site: string) {
  mkdirSync(join(site, 'assets'), { recursive: true });
  function prepare(version: Release) {
    const assets = join(builds[version], 'assets');
    for (const file of readdirSync(assets)) {
      const source = join(assets, file);
      const target = join(site, 'assets', file);
      if (!existsSync(target)) linkSync(source, target);
      else if (!readFileSync(source).equals(readFileSync(target))) {
        throw new Error(`Immutable asset collision: ${file}`);
      }
    }
  }
  function activate(version: Release) {
    prepare(version);
    const staged = join(site, '../next.html');
    copyFileSync(join(builds[version], 'index.html'), staged);
    renameSync(staged, join(site, 'index.html'));
  }
  function queue(version: Release) {
    const files = readdirSync(join(builds[version], 'assets')).filter(file => /^queue-.*\.js$/.test(file));
    if (files.length !== 1) throw new Error(`Expected one deferred queue in release ${version}`);
    return `/assets/${files[0]}`;
  }
  function retireQueue(version: Release) {
    unlinkSync(join(site, queue(version)));
  }
  activate('A');
  return { site, prepare, activate, queue, retireQueue };
}

// Give the existing Dispatch gateway a private Caddy upstream for each test.
export const test = base.extend<{ releases: ReturnType<typeof deployment> & { origin: string } }>({
  releases: async ({ request }, use) => {
    const temp = mkdtempSync(join(root, '.checks/host-'));
    const site = join(temp, 'site');
    const caddy = spawn('caddy', ['run', '--config', 'deploy/Caddyfile'], {
      cwd: root,
      env: { ...process.env, PORT: '0', BIND: '127.0.0.1', SITE_ROOT: site },
    });
    const closed = once(caddy, 'close');
    try {
      const releases = deployment(site);
      for await (const line of createInterface({ input: caddy.stderr })) {
        const address = /"actual_address":"(127\.0\.0\.1:\d+)"/.exec(line)?.[1];
        if (address) {
          const origin = `http://${address}`;
          await expect(await request.get(origin)).toBeOK();
          await use({ ...releases, origin });
          return;
        }
      }
      throw new Error('Caddy exited before reporting its release address');
    } finally {
      caddy.kill();
      await closed;
      rmSync(temp, { recursive: true, force: true });
    }
  },
  service: async ({ releases }, use) => {
    await withDispatch(use, releases.origin);
  },
});
