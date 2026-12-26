function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

// The caller owns the verified snapshot and reports the earliest next read in epoch ms.
// A new budget never overrides pacing from a previous watch of the same receipt.
export async function trackReceipt(
  read: (signal: AbortSignal) => Promise<{ retryAtMs: number } | { terminal: true }>,
  options: { signal: AbortSignal; timeoutMs: number; maxReads: number; notBeforeMs?: number },
) {
  const deadline = AbortSignal.timeout(options.timeoutMs);
  const signal = AbortSignal.any([options.signal, deadline]);
  const end = Date.now() + options.timeoutMs;
  let next = options.notBeforeMs ?? 0;
  for (let count = 0; count < options.maxReads; count++) {
    signal.throwIfAborted();
    if (next >= end) break;
    const delay = next - Date.now();
    if (delay > 0) await wait(delay, signal);
    signal.throwIfAborted();
    if (Date.now() >= end) break;
    const result = await read(signal);
    signal.throwIfAborted();
    if ('terminal' in result) return 'terminal';
    next = result.retryAtMs;
  }
  return 'paused';
}
