import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, get, type ServerResponse } from 'node:http';

const initialOrders = [
  { workspace: 'north', number: '42', title: 'Check dock lights', location: 'Pier 6' },
  { workspace: 'south', number: '42', title: 'Replace pump seal', location: 'Station 12' },
];

type Principal = 'alex' | 'blair';
type Reply = {
  path?: string;
  fault?: 'invalid' | 'problem' | 'unauthenticated' | 'forbidden';
  beforeRead?: Promise<void>;
  waitFor?: Promise<void>;
};

export type Dispatch = {
  origin: string;
  requests: string[];
  decisions: { path: string; principal: Principal | null; status: number }[];
  nextReply: (reply: Reply) => void;
  expire: () => void;
  revoke: (workspace: string, number: string) => void;
  rename: (workspace: string, number: string, title: string) => void;
};

const cookie = '__Host-dispatch=';
const attributes = '; Secure; HttpOnly; SameSite=Strict; Path=/';
const problems = {
  401: { code: 'unauthenticated', title: 'Session required' },
  403: { code: 'forbidden', title: 'Access denied' },
  404: { code: 'not_found', title: 'Resource not found' },
  503: { code: 'service_unavailable', title: 'Service unavailable' },
};

// Node HTTP tests have no browser cookie jar.
export async function signIn(origin: string, principal: Principal = 'alex') {
  const response = await fetch(`${origin}/auth/login`, {
    method: 'POST',
    headers: { Origin: origin, 'X-CSRF': '1', 'X-Principal': principal },
  });
  const session = response.headers.get('set-cookie')?.split(';')[0];
  if (response.status !== 200 || !session) throw new Error('Synthetic login failed');
  return { Cookie: session, 'X-Principal': principal };
}

async function respond(response: ServerResponse, body: unknown, status: number, waitFor?: Promise<void>) {
  const snapshot = JSON.stringify(body);
  response.writeHead(status, {
    'Content-Type': status === 200 ? 'application/json' : 'application/problem+json',
    'Cache-Control': 'no-store',
  });
  if (waitFor) {
    response.write(' ');
    await waitFor;
  }
  response.end(snapshot);
}

export async function withDispatch(run: (service: Dispatch) => Promise<void>, staticOrigin?: string) {
  const requests: string[] = [];
  const decisions: Dispatch['decisions'] = [];
  const replies: Reply[] = [];
  const sessions = new Map<string, Principal>();
  const orders = structuredClone(initialOrders);
  const revoked = new Set<string>();
  const server = createServer(async (request, response) => {
    const path = request.url?.split('?')[0] ?? '/';
    if (!/^\/(api|auth)(\/|$)/.test(path)) {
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
    const index = replies.findIndex(reply => (reply.path ? reply.path === path : !!match));
    const reply = index < 0 ? undefined : replies.splice(index, 1)[0];
    if (reply?.beforeRead) await reply.beforeRead;

    const cookies = request.headers.cookie?.split(/;\s*/).filter(value => value.startsWith(cookie));
    const key = cookies?.length === 1 ? cookies[0] : undefined;
    const principal = key ? (sessions.get(key) ?? null) : null;
    const expected = request.headers['x-principal'];
    function send(status: 200 | keyof typeof problems, body?: unknown) {
      if (match) decisions.push({ path, principal, status });
      const result =
        status === 200 ? (reply?.fault === 'invalid' ? {} : body) : { status, ...problems[status] };
      return respond(response, result, status, reply?.waitFor);
    }

    if (request.method === 'POST' && (path === '/auth/login' || path === '/auth/logout')) {
      const site = request.headers['sec-fetch-site'];
      if (
        request.headers.origin !== origin ||
        request.headers['x-csrf'] !== '1' ||
        (site !== undefined && site !== 'same-origin')
      ) {
        return send(403);
      }
      if (reply?.fault === 'problem') return send(503);
      if (path === '/auth/login') {
        if (expected !== 'alex' && expected !== 'blair') return send(403);
        if (key) sessions.delete(key);
        const session = cookie + randomUUID();
        sessions.set(session, expected);
        response.setHeader('Set-Cookie', session + attributes);
        return send(200, { principal: expected });
      }
      if (!key || !principal || expected !== principal) return send(401);
      sessions.delete(key);
      response.setHeader('Set-Cookie', `${cookie}${attributes}; Max-Age=0`);
      response.writeHead(204, { 'Cache-Control': 'no-store' }).end();
      return;
    }
    if (request.method !== 'GET') return send(404);
    if (path === '/api/status') return send(200, { status: 'ok' });
    if (path === '/auth/session') {
      if (reply?.fault === 'problem') return send(503);
      return principal ? send(200, { principal }) : send(401);
    }
    if (!match) return send(404);
    if (!principal || expected !== principal || reply?.fault === 'unauthenticated') return send(401);
    const [, workspace, number] = match;
    const rows = orders.filter(order => order.workspace === workspace);
    if (!rows.length) return send(404);
    if ((principal === 'blair' && workspace !== 'south') || reply?.fault === 'forbidden') return send(403);
    if (number && revoked.has(`${workspace}/${number}`)) return send(403);
    const body = number
      ? rows.find(order => order.number === number)
      : rows.filter(order => !revoked.has(`${workspace}/${order.number}`));
    if (!body) return send(404);
    if (reply?.fault === 'problem') return send(503);
    return send(200, body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP');
  const origin = `http://127.0.0.1:${address.port}`;
  try {
    await run({
      origin,
      requests,
      decisions,
      nextReply: reply => replies.push(reply),
      expire: () => sessions.clear(),
      revoke: (workspace, number) => revoked.add(`${workspace}/${number}`),
      rename: (workspace, number, title) => {
        const order = orders.find(item => item.workspace === workspace && item.number === number);
        if (!order) throw new Error('Unknown order');
        order.title = title;
      },
    });
  } finally {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
}
