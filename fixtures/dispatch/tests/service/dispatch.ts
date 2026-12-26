import { once } from 'node:events';
import { createServer, get, type ServerResponse } from 'node:http';

const orders = [
  { workspace: 'north', number: '42', title: 'Check dock lights', location: 'Pier 6' },
  { workspace: 'south', number: '42', title: 'Replace pump seal', location: 'Station 12' },
];

type Reply = { fault?: 'invalid' | 'problem'; waitFor?: Promise<void> };

export type Dispatch = {
  origin: string;
  requests: string[];
  nextReply: (reply: Reply) => void;
};

async function respond(response: ServerResponse, body: unknown, status: number, waitFor?: Promise<void>) {
  response.writeHead(status, {
    'Content-Type': status === 200 ? 'application/json' : 'application/problem+json',
    'Cache-Control': 'no-store',
  });
  if (waitFor) {
    response.write(' ');
    await waitFor;
  }
  response.end(JSON.stringify(body));
}

export async function withDispatch(run: (service: Dispatch) => Promise<void>, staticOrigin?: string) {
  const requests: string[] = [];
  let next: Reply | undefined;
  const server = createServer((request, response) => {
    const path = request.url?.split('?')[0] ?? '/';
    if (path !== '/api' && !path.startsWith('/api/')) {
      if (!staticOrigin || request.method !== 'GET') return response.writeHead(404).end();
      const headers = { accept: request.headers.accept ?? '*/*' };
      const upstream = get(staticOrigin, { path, headers }, asset => {
        response.writeHead(asset.statusCode ?? 502, asset.headers);
        asset.pipe(response);
      });
      upstream.on('error', () => response.destroy());
      response.on('close', () => upstream.destroy());
      return;
    }

    requests.push(`${request.method} ${path}`);
    const match = /^\/api\/workspaces\/([a-z]+)\/orders(?:\/([1-9][0-9]*))?$/.exec(path);
    const rows = orders.filter(order => order.workspace === match?.[1]);
    const body = match?.[2] ? rows.find(order => order.number === match[2]) : rows;
    if (request.method !== 'GET' || !rows.length || !body) {
      return respond(response, { status: 404, code: 'not_found', title: 'Resource not found' }, 404);
    }

    const reply = next;
    next = undefined;
    if (reply?.fault === 'problem') {
      return respond(
        response,
        { status: 503, code: 'service_unavailable', title: 'Service unavailable' },
        503,
        reply.waitFor,
      );
    }
    return respond(response, reply?.fault === 'invalid' ? {} : body, 200, reply?.waitFor);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP');
    await run({
      origin: `http://127.0.0.1:${address.port}`,
      requests,
      nextReply: reply => {
        next = reply;
      },
    });
  } finally {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
}
