import { afterEach, expect, test, vi } from 'vitest';
import { trackReceipt } from '../../src/platform/track-receipt';

afterEach(() => {
  vi.useRealTimers();
});

test('a resumed watch respects the previous poll and stops before an out-of-budget read', async () => {
  vi.useFakeTimers();
  const start = Date.now();
  const reads: number[] = [];
  const watch = trackReceipt(
    async () => {
      reads.push(Date.now() - start);
      return { retryAtMs: Date.now() + 2000 };
    },
    { signal: new AbortController().signal, notBeforeMs: start + 500, timeoutMs: 4500, maxReads: 10 },
  );
  await vi.advanceTimersByTimeAsync(10000);
  await expect(watch).resolves.toBe('paused');
  expect(reads).toEqual([500, 2500]);
});

test('cancellation interrupts the wait and discards a late terminal reply', async () => {
  const controller = new AbortController();
  const options = { signal: controller.signal, timeoutMs: 4000, maxReads: 3 };
  let reads = 0;
  async function read() {
    reads++;
    return { terminal: true } as const;
  }
  const waiting = trackReceipt(read, { ...options, notBeforeMs: Date.now() + 1000 });
  const pending = trackReceipt(read, options);
  controller.abort();
  await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(reads).toBe(1);
});
