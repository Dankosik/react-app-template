import { expect, test } from 'vitest';
import { withLoopback } from './loopback';

test('a deliberate interruption leaves the next request usable and the listener closes afterwards', async () => {
  let url = '';
  let requests = 0;
  await withLoopback(
    (_, response) => {
      requests++;
      if (requests === 1) response.write('partial', () => response.destroy());
      else response.end('complete');
    },
    async origin => {
      url = origin;
      const partial = await fetch(origin);
      expect(partial.status).toBe(200);
      await expect(partial.text()).rejects.toThrow();
      expect(await (await fetch(origin)).text()).toBe('complete');
    },
  );
  expect(requests).toBe(2);
  await expect(fetch(url)).rejects.toThrow();
});

test('a rejected handler fails its scenario before the client reports a dropped connection', async () => {
  const failure = new Error('Rejected before headers');
  let request: Promise<Response> | undefined;
  const scenario = withLoopback(
    async () => {
      throw failure;
    },
    async origin => {
      request = fetch(origin);
      await request;
    },
  );
  await expect(scenario).rejects.toBe(failure);
  await expect(request).rejects.toThrow();
});

test('a rejected handler interrupts a started body and reports the original error', async () => {
  const failure = new Error('Rejected after headers');
  let fail!: () => void;
  const gate = new Promise<void>((_, reject) => {
    fail = () => reject(failure);
  });
  let partial: Response | undefined;
  const scenario = withLoopback(
    async (_, response) => {
      response.write('partial');
      await gate;
    },
    async origin => {
      partial = await fetch(origin);
      fail();
      await new Promise(() => {});
    },
  );
  await expect(scenario).rejects.toBe(failure);
  expect(partial?.status).toBe(200);
  await expect(partial?.text()).rejects.toThrow();
});
