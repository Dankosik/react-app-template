import { afterEach, expect, test, vi } from 'vitest';
import { createIntent } from '../../src/platform/intent';

const signal = new AbortController().signal;
afterEach(() => {
  vi.useRealTimers();
});

test('one immutable intent shares a pending attempt and retains the recovered receipt', async () => {
  const input = { target: 'first', version: 3, body: { count: 2 } };
  const seen: [string, string, number, number][] = [];
  const run = createIntent(
    input,
    async (value, key) => {
      seen.push([key, value.target, value.version, value.body.count]);
      value.body.count++;
      if (seen.length === 1) throw new Error('lost');
      return { kind: 'accepted', receipt: 42 };
    },
    10000,
  );
  const first = run(signal);
  const duplicate = run(signal);
  await expect(first).resolves.toEqual({ kind: 'unknown' });
  await expect(duplicate).resolves.toEqual({ kind: 'unknown' });
  expect(seen).toHaveLength(1);
  input.target = 'second';
  input.body.count = 5;
  input.version++;
  await expect(run(signal)).resolves.toEqual({ kind: 'accepted', receipt: 42 });
  await expect(run(signal)).resolves.toEqual({ kind: 'accepted', receipt: 42 });
  expect(seen).toEqual([[expect.any(String), 'first', 3, 2], seen[0]]);
});

test('unsupported, expired and blocked attempts never send again', async () => {
  vi.useFakeTimers();
  const sent: string[] = [];
  async function send(input: string) {
    sent.push(input);
    if (input === 'blocked') return { kind: 'blocked', reason: 'mismatch' } as const;
    throw new Error('lost');
  }
  const once = createIntent('once', send);
  const limited = createIntent('limited', send, 1000);
  const blocked = createIntent('blocked', send, 1000);
  await once(signal);
  await limited(signal);
  await blocked(signal);
  await expect(once(signal)).resolves.toEqual({ kind: 'unsupported' });
  await expect(blocked(signal)).resolves.toEqual({ kind: 'blocked', reason: 'mismatch' });
  await vi.advanceTimersByTimeAsync(1000);
  await expect(limited(signal)).resolves.toEqual({ kind: 'expired' });
  expect(sent).toEqual(['once', 'limited', 'blocked']);
});
