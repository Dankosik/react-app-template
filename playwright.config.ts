import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4387';

export default defineConfig({
  testDir: './tests/browser',
  forbidOnly: !!process.env.CI,
  use: { baseURL: origin, trace: 'retain-on-failure' },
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
