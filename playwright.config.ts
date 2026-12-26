import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const container = process.env.CONTAINER_TEST === '1';
const address = process.env.SITE_ADDRESS;
const traceSafe = /(?:^|\s)@trace-safe(?:\s|$)/;

// Failure prompts can include a page snapshot even when tracing is off.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

// Route termination through Playwright's SIGINT teardown for its detached web server.
if (!process.env.TEST_WORKER_INDEX) {
  process.once('SIGTERM', () => process.kill(process.pid, 'SIGINT'));
}

export default defineConfig({
  testDir: './tests/browser',
  forbidOnly: !!process.env.CI,
  // Playwright exports the server's named capture before workers load this config.
  use: { ...(address && { baseURL: `http://${address}` }), trace: 'off' },
  projects: [
    { name: 'private', grepInvert: traceSafe, outputDir: resolve('test-results/private') },
    {
      name: 'synthetic',
      grep: traceSafe,
      outputDir: resolve('test-results/synthetic'),
      // Source files and failure reports can include adjacent private tests.
      use: { trace: { mode: 'retain-on-failure', sources: false, attachments: false } },
    },
  ],
  webServer: {
    command: container
      ? `exec sh scripts/test-container.sh ${randomUUID()}`
      : 'caddy run --config deploy/Caddyfile',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    env: { PORT: '0', BIND: '127.0.0.1', SITE_ROOT: 'dist' },
    // Let the owner allocate the listener. Never probe or reuse a foreign server.
    wait: container
      ? { stdout: /^(?<site_address>127\.0\.0\.1:\d+)\n.*"msg":"server running"/ms }
      : { stderr: /"actual_address":"(?<site_address>127\.0\.0\.1:\d+)".*"msg":"server running"/s },
  },
});
