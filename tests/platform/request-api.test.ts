import { expect, test } from 'vitest';
import { requestApi } from '../../src/platform/request-api';

test('a JSON operation accepts only its declared success status', async () => {
  function read(status: number, successStatus?: number) {
    const data = { id: 'receipt' };
    const response = Response.json(data, { status });
    return requestApi(
      async () => ({ response, data }),
      () => data,
      {
        timeoutMs: 1000,
        ...(successStatus === undefined ? {} : { successStatus }),
      },
    );
  }
  await expect(read(202)).rejects.toMatchObject({ kind: 'unexpected' });
  await expect(read(202, 202)).resolves.toEqual({ id: 'receipt' });
  await expect(read(200, 202)).rejects.toMatchObject({ kind: 'unexpected' });
  await expect(read(403, 403)).rejects.toMatchObject({ kind: 'unexpected' });
});

test('only a returned product error can escape the problem decoder', async () => {
  const error = { detail: 'private diagnostic' };
  const response = Response.json(error, {
    status: 409,
    headers: { 'Content-Type': 'application/problem+json' },
  });
  const conflict = new Error('conflict');
  function request(problem: (status: number, body: unknown) => Error) {
    return requestApi(
      async () => ({ response, error }),
      () => null,
      { timeoutMs: 1000, problem },
    );
  }
  await expect(request(() => conflict)).rejects.toBe(conflict);
  const rejected = request((_, body) => {
    throw new Error(JSON.stringify(body));
  });
  await expect(rejected).rejects.toMatchObject({ kind: 'unexpected', message: 'unexpected' });
  await expect(rejected).rejects.not.toHaveProperty('cause');
});
