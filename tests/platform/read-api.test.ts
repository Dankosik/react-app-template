import { expect, test } from 'vitest';
import { readApi } from '../../src/platform/read-api';

test('a JSON operation accepts only its declared success status', async () => {
  function read(status: number, successStatus?: number) {
    const data = { id: 'receipt' };
    const response = Response.json(data, { status });
    return readApi(
      async () => ({ response, data }),
      () => data,
      {
        signal: new AbortController().signal,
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
