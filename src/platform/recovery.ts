function entry(shell: Document) {
  const scripts = shell.querySelectorAll('script[type="module"][src]');
  return scripts.length === 1 ? scripts[0]?.getAttribute('src') : undefined;
}

// Probe the public shell only after a failed import. Never execute its contents or
// navigate to a URL from the response. A different entry also covers a rollback.
export async function hasChangedEntry(signal: AbortSignal): Promise<boolean> {
  const loaded = entry(document);
  if (!loaded) return false;
  try {
    const response = await fetch('/', {
      signal,
      headers: { Accept: 'text/html' },
      mode: 'same-origin',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-store',
    });
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (response.status !== 200 || type !== 'text/html') {
      await response.body?.cancel();
      return false;
    }
    const current = entry(new DOMParser().parseFromString(await response.text(), 'text/html'));
    return !!current && current !== loaded;
  } catch {
    // Missing evidence leaves the original failure unclassified.
    return false;
  }
}
