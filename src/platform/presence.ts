type Options = {
  url: string;
  join: string;
  renewMs: number;
  timeoutMs: number;
  receive: (snapshot: unknown) => boolean;
  retryDelay: (closeCode: number | undefined, attempt: number) => number | undefined;
};

// Each renewal requests a fresh snapshot. Only an accepted snapshot proves liveness.
export function watchPresence({ url, join, renewMs, timeoutMs, receive, retryDelay }: Options) {
  let release: () => void;
  let attempt = 0;

  function reconnect(code?: number) {
    const delay = retryDelay(code, attempt++);
    if (delay === undefined) return;
    const timer = window.setTimeout(connect, delay);
    release = () => window.clearTimeout(timer);
  }

  function connect() {
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      reconnect();
      return;
    }

    let renewal: number | undefined;
    let deadline = window.setTimeout(disconnect, timeoutMs);
    function stop() {
      window.clearInterval(renewal);
      window.clearTimeout(deadline);
      socket.onopen = socket.onmessage = socket.onclose = null;
      socket.close();
    }
    release = stop;
    function disconnect(event?: CloseEvent) {
      stop();
      reconnect(event?.code);
    }
    socket.onclose = disconnect;
    socket.onopen = () => {
      socket.send(join);
      renewal = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send(join);
      }, renewMs);
    };
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      let snapshot: unknown;
      try {
        snapshot = JSON.parse(data);
      } catch {
        return;
      }
      if (!receive(snapshot)) return;
      window.clearTimeout(deadline);
      deadline = window.setTimeout(disconnect, timeoutMs);
    };
  }

  connect();
  return () => release?.();
}
