type Failure = 'transport' | 'cancelled' | 'timeout' | 'unexpected';
type ApiReply<T> = { response: Response; data?: T; error?: unknown };

export class ApiReadError extends Error {
  constructor(readonly kind: Failure) {
    super(kind);
  }
}

// Keep the generated client's method, URL, parameters and Fetch options at the call site.
// The client consumes both success and error bodies before resolving.
export async function readApi<T>(
  request: (signal: AbortSignal) => Promise<ApiReply<T>>,
  decode: (body: unknown) => NoInfer<T>,
  options: {
    signal: AbortSignal;
    timeoutMs: number;
    successStatus?: number;
    problem?: (status: number, body: unknown) => Error | undefined;
  },
): Promise<T> {
  const deadline = AbortSignal.timeout(options.timeoutMs);
  const signal = AbortSignal.any([options.signal, deadline]);
  let reply: ApiReply<T>;
  try {
    reply = await request(signal);
    signal.throwIfAborted();
  } catch (error) {
    if (signal.aborted) {
      throw new ApiReadError(signal.reason === deadline.reason ? 'timeout' : 'cancelled');
    }
    // JSON parser exceptions can contain fragments of a private reply.
    throw new ApiReadError(error instanceof SyntaxError ? 'unexpected' : 'transport');
  }

  const { response, data, error } = reply;
  const media = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
  if (!response.ok && media === 'application/problem+json') {
    const problem = options.problem?.(response.status, error);
    if (problem) throw problem;
  }
  if (
    !response.ok ||
    response.status !== (options.successStatus ?? 200) ||
    media !== 'application/json' ||
    data === undefined
  ) {
    throw new ApiReadError('unexpected');
  }
  try {
    return decode(data);
  } catch {
    throw new ApiReadError('unexpected');
  }
}
