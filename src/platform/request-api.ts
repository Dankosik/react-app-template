type Failure = 'transport' | 'cancelled' | 'timeout' | 'unexpected';
type ApiReply<T> = { response: Response; data?: T; error?: unknown };

export class ApiRequestError extends Error {
  constructor(readonly kind: Failure) {
    super(kind);
  }
}

// Keep the generated client's method, URL, parameters and Fetch options at the call site.
// The client consumes both success and error bodies before resolving.
export async function requestApi<T>(
  request: (signal: AbortSignal) => Promise<ApiReply<T>>,
  decode: (body: unknown) => NoInfer<T>,
  options: {
    signal?: AbortSignal;
    timeoutMs: number;
    successStatus?: number;
    problem?: (status: number, body: unknown) => Error | undefined;
  },
): Promise<T> {
  const deadline = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  let reply: ApiReply<T>;
  try {
    reply = await request(signal);
    signal.throwIfAborted();
  } catch (error) {
    if (signal.aborted) {
      throw new ApiRequestError(signal.reason === deadline.reason ? 'timeout' : 'cancelled');
    }
    // JSON parser exceptions can contain fragments of a private reply.
    throw new ApiRequestError(error instanceof SyntaxError ? 'unexpected' : 'transport');
  }

  const { response, data, error } = reply;
  const media = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
  // Both decoders may throw diagnostics containing private response data.
  // Only an explicitly returned problem is safe to pass to the caller.
  let problem: Error | undefined;
  try {
    if (
      response.ok &&
      response.status === (options.successStatus ?? 200) &&
      media === 'application/json' &&
      data !== undefined
    ) {
      return decode(data);
    }
    if (!response.ok && media === 'application/problem+json') {
      problem = options.problem?.(response.status, error);
    }
  } catch {
    throw new ApiRequestError('unexpected');
  }
  throw problem ?? new ApiRequestError('unexpected');
}
