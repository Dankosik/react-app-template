import { useEffect, useRef, useState } from 'react';

type Upload<T> = {
  url: string | URL;
  headers: HeadersInit;
  timeoutMs: number;
  decode: (status: number, body: unknown) => T;
};

async function post<T>(file: File, options: Upload<T>, stop: AbortSignal) {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(options.timeoutMs)]);
  const response = await fetch(options.url, {
    method: 'POST',
    body: file,
    headers: options.headers,
    mode: 'same-origin',
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal,
  });
  const media = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
  if (media !== (response.ok ? 'application/json' : 'application/problem+json')) {
    await response.body?.cancel();
    return;
  }
  const body: unknown = await response.json();
  signal.throwIfAborted();
  return options.decode(response.status, body);
}

// One raw file POST at a time, with an indeterminate wait through receipt decoding.
// Canceling the wait still calls the owner's recovery path. Unmounting retires it.
export function useUpload() {
  const active = useRef<AbortController | null>(null);
  const [sending, setSending] = useState(false);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );

  async function send<T>(file: File, options: Upload<T>, settle: (result: T | undefined) => void) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setSending(true);
    // Neither a network error nor a malformed receipt proves rejection.
    const result = await post(file, options, controller.signal).catch(() => undefined);
    if (active.current !== controller) return;
    active.current = null;
    setSending(false);
    settle(result);
  }

  return { send, sending, cancel: () => active.current?.abort() };
}
