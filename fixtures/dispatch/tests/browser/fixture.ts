import { test as base, type Page } from '@playwright/test';
import { type Dispatch, withDispatch } from '../service/dispatch';

// Keep cookie headers and editor contents out of CI traces and failure snapshots.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
export const test = base.extend<{ service: Dispatch }>({
  service: async ({ baseURL }, use) => {
    await withDispatch(use, baseURL);
  },
});

export const north = '/workspaces/north/orders/42';
export const south = '/workspaces/south/orders/42';

// Simulate a transport that delivers the actual HTTP body even after cancellation.
export function deliverLate(page: Page, order: string) {
  return page.addInitScript(path => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, options) =>
      input instanceof Request && new URL(input.url).pathname === path
        ? fetch(input, { ...options, signal: null })
        : fetch(input, options);
  }, `/api${order}`);
}

export function hold() {
  let release!: () => void;
  const pending = new Promise<void>(resolve => {
    release = resolve;
  });
  return { pending, release };
}
