import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4387';
const traceSafe = /(?:^|\s)@trace-safe(?:\s|$)/;

// Failure prompts can include a page snapshot even when tracing is off.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

export default defineConfig({
  testDir: './tests/browser',
  forbidOnly: !!process.env.CI,
  use: { baseURL: origin, trace: 'off' },
  projects: [
    { name: 'private', grepInvert: traceSafe, outputDir: resolve('test-results/private') },
    {
      name: 'synthetic',
      grep: traceSafe,
      outputDir: resolve('test-results/synthetic'),
      use: { trace: 'retain-on-failure' },
    },
  ],
  webServer: {
    command:
      process.env.CONTAINER_TEST === '1'
        ? 'docker run --rm -p 127.0.0.1:4387:8080 react-app-template:check'
        : 'caddy run --config deploy/Caddyfile',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    env: { PORT: '4387', BIND: '127.0.0.1', SITE_ROOT: 'dist' },
    url: origin,
  },
});
