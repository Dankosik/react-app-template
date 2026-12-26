import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { json } from 'node:stream/consumers';

// Inspect the whole request in memory for one disposable scenario.
export function diagnosticSink() {
  const reports: {
    method: string | undefined;
    url: string | undefined;
    headers: IncomingHttpHeaders;
    body: unknown;
  }[] = [];
  const controls = { reports, mode: 'accept' as 'accept' | 'reject' | 'stall', pending: 0 };
  async function receive(request: IncomingMessage, response: ServerResponse, origin: string) {
    if (
      request.method !== 'POST' ||
      request.headers.origin !== origin ||
      request.headers['content-type'] !== 'application/json'
    ) {
      return response.writeHead(403).end();
    }
    const body = await json(request).catch(() => undefined);
    if (body === undefined) return response.writeHead(400).end();
    reports.push({ method: request.method, url: request.url, headers: request.headers, body });
    if (controls.mode === 'stall') {
      controls.pending++;
      response.on('close', () => controls.pending--);
      return;
    }
    return response.writeHead(controls.mode === 'reject' ? 503 : 204).end();
  }
  return { controls, receive };
}
