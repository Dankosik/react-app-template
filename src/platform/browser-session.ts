type SessionRequest = {
  method: 'GET' | 'POST';
  timeoutMs: number;
  headers?: HeadersInit;
  signal?: AbortSignal;
};

// Keep cookie-backed requests on this origin. Redirects (including an HTML
// sign-in page) and unrecognized replies never confirm a session transition.
export async function requestWithSession<T>(
  url: string | URL,
  options: SessionRequest,
  decode: (status: number, body: unknown) => T,
): Promise<T> {
  const deadline = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json, application/problem+json');
  try {
    const response = await fetch(url, {
      method: options.method,
      signal,
      headers,
      mode: 'same-origin',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    });
    if (response.status === 204) return decode(response.status, undefined);
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (type !== (response.ok ? 'application/json' : 'application/problem+json')) {
      await response.body?.cancel();
      throw new Error();
    }
    return decode(response.status, await response.json());
  } catch {
    signal.throwIfAborted();
    // Both JSON parsing and runtime schema errors may include response data.
    throw new Error('Session request failed');
  }
}
