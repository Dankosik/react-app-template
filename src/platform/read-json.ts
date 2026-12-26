export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

export async function readJson<T>(
  url: string | URL,
  decode: (body: unknown) => T,
  options: { signal: AbortSignal; timeoutMs: number },
): Promise<T> {
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) {
    await response.body?.cancel();
    throw new HttpError(response.status);
  }
  return decode(await response.json());
}
