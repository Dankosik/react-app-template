type DownloadOptions = {
  signal: AbortSignal;
  timeoutMs: number;
  headers?: HeadersInit;
  mediaType: string;
  maxBytes: number;
  accept: (bytes: Uint8Array) => boolean;
  filename: (headers: Headers) => string;
};

type Result = 'offered' | 'failed' | { status: number };

// For small, fixed-length, uncompressed files. The browser owns the decision to save.
export async function download(url: string | URL, options: DownloadOptions): Promise<Result> {
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs)]);
  const headers = new Headers(options.headers);
  headers.set('Accept', options.mediaType);
  try {
    const request = new Request(url, {
      headers,
      signal,
      mode: 'same-origin',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    });
    const response = await fetch(request);
    const media = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
    const length = Number(response.headers.get('Content-Length'));
    if (
      response.status !== 200 ||
      media !== options.mediaType ||
      response.headers.has('Content-Encoding') ||
      !Number.isSafeInteger(length) ||
      length <= 0 ||
      length > options.maxBytes
    ) {
      await response.body?.cancel();
      return response.ok ? 'failed' : { status: response.status };
    }

    const file = await response.arrayBuffer();
    if (signal.aborted || file.byteLength !== length || !options.accept(new Uint8Array(file)))
      return 'failed';
    const link = document.createElement('a');
    link.download = options.filename(response.headers);
    link.href = URL.createObjectURL(new Blob([file], { type: options.mediaType }));
    try {
      link.click();
    } finally {
      // Give the browser time to start reading the blob after click() returns.
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
    return 'offered';
  } catch {
    return 'failed';
  }
}
