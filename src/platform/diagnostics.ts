// Only product constants and a fresh reference can enter the report.
export function createReporter<const Category extends string>({
  destination,
  release,
  categories,
  signal,
}: {
  destination: string;
  release: string;
  categories: readonly Category[];
  signal: AbortSignal;
}) {
  return function report(category: Category) {
    if (signal.aborted || !categories.includes(category)) return;
    try {
      const reference = crypto.randomUUID();
      void fetch(destination, {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ release, category, reference }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
      })
        .then(response => response.body?.cancel())
        .catch(() => {
          // Delivery is best effort. Never report the sink's own failures.
        });
      return reference;
    } catch {
      // Even unavailable browser facilities must leave normal recovery intact.
      return;
    }
  };
}
