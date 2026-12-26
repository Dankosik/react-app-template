type Subscription = {
  event: string;
  timeoutMs: number;
  maxReconnects: number;
  onOpen: () => void;
  onMessage: (data: string) => void;
  onError: (status: { retrying: boolean; wasOpen: boolean }) => void;
};

// EventSource owns parsing and retry pacing. Bound both the number of retries
// and the time allowed for a connection (including the browser's retry delay).
export function subscribe(url: string, options: Subscription) {
  const source = new EventSource(url);
  let retries = 0;
  let open = false;
  let timer = setTimeout(timeout, options.timeoutMs);
  function close() {
    clearTimeout(timer);
    source.removeEventListener(options.event, receive);
    source.onopen = null;
    source.onerror = null;
    source.close();
  }
  function timeout() {
    close();
    options.onError({ retrying: false, wasOpen: false });
  }
  function receive(event: Event) {
    if (event instanceof MessageEvent && typeof event.data === 'string') options.onMessage(event.data);
  }
  source.addEventListener(options.event, receive);
  source.onopen = () => {
    clearTimeout(timer);
    open = true;
    options.onOpen();
  };
  source.onerror = () => {
    const retrying = source.readyState === EventSource.CONNECTING && retries < options.maxReconnects;
    if (retrying) {
      retries++;
      clearTimeout(timer);
      timer = setTimeout(timeout, options.timeoutMs);
    } else close();
    options.onError({ retrying, wasOpen: open });
    open = false;
  };
  return close;
}
