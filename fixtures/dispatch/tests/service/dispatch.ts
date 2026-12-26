import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, get, type ServerResponse } from 'node:http';
import { json } from 'node:stream/consumers';
import { z } from 'zod';
import type { components } from '../../src/product/dispatch';
import { attachmentRecords } from './attachments';
import { diagnosticSink } from './diagnostics';
import { editBody, validateEdit, visitBody, visitRecords } from './operations';
import { attachPresence } from './presence';
import { type ReportFault, sendReport } from './report';
import { orderStream } from './stream';

type Order = components['schemas']['Order'];

const initial = {
  version: 1,
  priority: 'normal' as const,
  windows: [{ id: 'first', start: '09:00', end: '10:00' }],
};
const initialOrders: Order[] = [
  { ...initial, workspace: 'north', number: '42', title: 'Check dock lights', location: 'Pier 6' },
  { ...initial, workspace: 'south', number: '42', title: 'Replace pump seal', location: 'Station 12' },
  ...Array.from({ length: 1000 }, (_, index): Order => {
    const number = 1000 + index;
    return {
      ...initial,
      workspace: 'north',
      number: String(number),
      location: `Berth ${index + 1}`,
      title:
        index % 2 === 0
          ? `Inspect mooring lines at berth ${index + 1}`
          : `Test the emergency lights at berth ${index + 1} and replace any damaged fittings along the access ramp before the next night shift`,
      priority: number % 3 === 0 ? 'urgent' : 'normal',
    };
  }),
];

const orderSearch = z.strictObject({
  page: z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .transform(Number)
    .pipe(z.int())
    .default(1),
  size: z.enum(['25', '500']).transform(Number).default(25),
  prefix: z
    .string()
    .regex(/^[1-9][0-9]{0,8}$/)
    .optional(),
  priority: z.enum(['normal', 'urgent']).optional(),
  sort: z.enum(['asc', 'desc']).optional(),
});

function orderPage(rows: Order[], search: URLSearchParams) {
  const params = Object.fromEntries(search);
  if (Object.keys(params).length !== search.size) return;
  const parsed = orderSearch.safeParse(params);
  if (!parsed.success) return;
  const { page, size, prefix, priority, sort } = parsed.data;
  const matches = rows.filter(
    row => (!prefix || row.number.startsWith(prefix)) && (!priority || row.priority === priority),
  );
  matches.sort((a, b) => {
    if (sort && a.priority !== b.priority) {
      const first = sort === 'asc' ? 'normal' : 'urgent';
      return a.priority === first ? -1 : 1;
    }
    return Number(a.number) - Number(b.number);
  });
  const start = (page - 1) * size;
  return { items: matches.slice(start, start + size), total: matches.length, available: rows.length };
}

type Principal = components['schemas']['Principal'];
type Reply = {
  report?: ReportFault;
  problemDetail?: string;
  path?: string;
  method?: 'GET' | 'POST' | 'PUT';
  fault?:
    | 'invalid'
    | 'problem'
    | 'unauthenticated'
    | 'forbidden'
    | 'dropBefore'
    | 'dropAfter'
    | 'unknownField';
  beforeRead?: Promise<void>;
  beforeAccept?: Promise<void>;
  waitFor?: Promise<void>;
};

export type Dispatch = ReturnType<typeof visitRecords>['controls'] & {
  presence: ReturnType<typeof attachPresence>['controls'];
  attachments: ReturnType<typeof attachmentRecords>['attachments'];
  receiving: ReturnType<typeof attachmentRecords>['receiving'];
  stream: ReturnType<typeof orderStream>['controls'];
  diagnostics: ReturnType<typeof diagnosticSink>['controls'];
  origin: string;
  requests: string[];
  edits: Order[];
  decisions: { path: string; principal: Principal | null; status: number }[];
  nextReply: (reply: Reply) => void;
  expire: () => void;
  revoke: (workspace: string, number: string) => void;
  rename: (workspace: string, number: string, title: string) => void;
};

const cookie = '__Host-dispatch=';
function canAccess(principal: Principal, workspace: string) {
  return principal === 'alex' || workspace === 'south';
}

function sessionKey(header: string | undefined) {
  const cookies = header?.split(/;\s*/).filter(value => value.startsWith(cookie));
  return cookies?.length === 1 ? cookies[0] : undefined;
}
const attributes = '; Secure; HttpOnly; SameSite=Strict; Path=/';
const problems = {
  400: { code: 'invalid_request', title: 'Invalid request' },
  401: { code: 'unauthenticated', title: 'Session required' },
  403: { code: 'forbidden', title: 'Access denied' },
  404: { code: 'not_found', title: 'Resource not found' },
  409: { title: 'Cannot replay visit request' },
  410: { code: 'expired', title: 'Replay expired' },
  412: { code: 'stale_version', title: 'Order changed' },
  413: { code: 'too_large', title: 'File too large' },
  415: { code: 'unsupported_file', title: 'Unsupported file' },
  422: { code: 'validation', title: 'Check the order details' },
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
    'Content-Type': status < 400 ? 'application/json' : 'application/problem+json',
    'Cache-Control': 'no-store',
  });
  if (waitFor) {
    response.write(' ');
    await waitFor;
  }
  response.end(snapshot);
}

// Closing a reused socket before any response bytes can cause a transparent browser retry.
// Simulate an interrupted JSON reply without delivering a usable result.
function dropReply(response: ServerResponse, status: number) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.write(' ', () => response.destroy());
}

export async function withDispatch(run: (service: Dispatch) => Promise<void>, staticOrigin?: string) {
  const requests: string[] = [];
  const decisions: Dispatch['decisions'] = [];
  const replies: Reply[] = [];
  const sessions = new Map<string, Principal>();
  const orders = structuredClone(initialOrders);
  const edits: Order[] = [];
  const records = visitRecords();
  const files = attachmentRecords();
  const stream = orderStream();
  const diagnostics = diagnosticSink();
  const revoked = new Set<string>();
  const server = createServer(async (request, response) => {
    const path = request.url?.split('?')[0] ?? '/';
    if (!/^\/(api|auth)(\/|$)/.test(path)) {
      if (!staticOrigin || request.method !== 'GET') return response.writeHead(404).end();
      const validator = request.headers['if-none-match'];
      const headers = {
        accept: request.headers.accept ?? '*/*',
        ...(validator && { 'if-none-match': validator }),
      };
      const upstream = get(staticOrigin, { path, headers }, asset => {
        response.writeHead(asset.statusCode ?? 502, asset.headers);
        asset.pipe(response);
      });
      upstream.on('error', () => response.destroy());
      response.on('close', () => upstream.destroy());
      return;
    }

    requests.push(`${request.method} ${path}`);
    if (path === '/api/diagnostics') return diagnostics.receive(request, response, origin);
    const match =
      /^\/api\/workspaces\/([a-z]+)\/orders(?:\/([1-9][0-9]*)(\/attachments|\/report|\/visits(?:\/([^/]+))?)?)?$/.exec(
        path,
      );
    const binary = match?.[3] === '/attachments' || match?.[3] === '/report';
    const index = replies.findIndex(
      reply =>
        (!reply.method || reply.method === request.method) &&
        (reply.path ? reply.path === path : !!match && !binary),
    );
    const reply = index < 0 ? undefined : replies.splice(index, 1)[0];
    const write = match && (request.method === 'POST' || request.method === 'PUT');
    const payload =
      write && !binary && request.headers['content-type']?.split(';')[0] === 'application/json'
        ? await json(request).catch(() => undefined)
        : undefined;
    if (reply?.beforeRead) await reply.beforeRead;

    const key = sessionKey(request.headers.cookie);
    const principal = key ? (sessions.get(key) ?? null) : null;
    const expected = request.headers['x-principal'];
    function send(status: 200 | 202 | keyof typeof problems, body?: object) {
      if (match) decisions.push({ path, principal, status });
      if (reply?.fault === 'dropAfter') return dropReply(response, status);
      const result =
        status === 200 || status === 202
          ? reply?.fault === 'invalid'
            ? {}
            : body
          : { status, ...problems[status], ...body };
      return respond(response, result, status, reply?.waitFor);
    }

    const sessionChange = request.method === 'POST' && (path === '/auth/login' || path === '/auth/logout');
    if (sessionChange || write) {
      const site = request.headers['sec-fetch-site'];
      if (
        request.headers.origin !== origin ||
        request.headers['x-csrf'] !== '1' ||
        (site !== undefined && site !== 'same-origin')
      ) {
        return send(403);
      }
    }
    if (sessionChange) {
      if (reply?.fault === 'problem') return send(503);
      if (path === '/auth/login') {
        if (expected !== 'alex' && expected !== 'blair') return send(403);
        if (key) {
          sessions.delete(key);
          stream.retire(key);
        }
        const session = cookie + randomUUID();
        sessions.set(session, expected);
        response.setHeader('Set-Cookie', session + attributes);
        return send(200, { principal: expected });
      }
      if (!key || !principal || expected !== principal) return send(401);
      sessions.delete(key);
      stream.retire(key);
      response.setHeader('Set-Cookie', `${cookie}${attributes}; Max-Age=0`);
      response.writeHead(204, { 'Cache-Control': 'no-store' }).end();
      return;
    }
    if (request.method === 'GET' && path === '/api/status') return send(200, { status: 'ok' });
    if (request.method === 'GET' && path === '/auth/session') {
      if (reply?.fault === 'problem') return send(503);
      return principal ? send(200, { principal }) : send(401);
    }
    const events = /^\/api\/workspaces\/([a-z]+)\/events$/.exec(path);
    const operation = match ?? events;
    if (!operation) return send(404);
    if (!key || !principal || (!events && expected !== principal) || reply?.fault === 'unauthenticated')
      return send(401);
    const [, workspace = '', number, resource, receipt] = operation;
    const rows = orders.filter(order => order.workspace === workspace);
    if (!rows.length) return send(404);
    if (!canAccess(principal, workspace) || reply?.fault === 'forbidden') return send(403);
    if (number && revoked.has(`${workspace}/${number}`)) return send(403);
    if (reply?.fault === 'problem') return send(503, { detail: reply.problemDetail });
    if (events) {
      if (request.method !== 'GET') return send(404);
      const site = request.headers['sec-fetch-site'];
      if ((site && site !== 'same-origin') || (request.headers.origin && request.headers.origin !== origin))
        return send(403);
      if (!stream.controls.available) return send(503);
      return stream.connect(response, workspace, key);
    }
    if (!number) {
      if (request.method !== 'GET') return send(404);
      const available = rows.filter(order => !revoked.has(`${workspace}/${order.number}`));
      const page = orderPage(available, new URL(request.url ?? '/', origin).searchParams);
      return page ? send(200, page) : send(400);
    }
    const order = rows.find(order => order.number === number);
    if (!order) return send(404);
    if (resource === '/attachments') {
      if (request.method === 'GET') return send(200, files.list(order));
      if (request.method !== 'POST') return send(404);
      const result = await files.accept(
        request,
        response,
        { principal, workspace: order.workspace, number },
        () => {
          if (sessions.get(key) !== principal) return 401;
          if (revoked.has(`${workspace}/${number}`)) return 403;
          return undefined;
        },
        reply?.beforeAccept,
      );
      return typeof result === 'number' ? send(result) : send(200, result);
    }
    if (resource === '/report') {
      if (request.method !== 'GET' || number !== '42' || (workspace !== 'north' && workspace !== 'south')) {
        return send(404);
      }
      decisions.push({ path, principal, status: 200 });
      return sendReport(
        response,
        workspace,
        reply?.report,
        reply?.waitFor,
        () => sessions.get(key) === principal && !revoked.has(`${workspace}/${number}`),
      );
    }
    if (!resource) {
      if (request.method === 'GET') {
        response.setHeader('ETag', `"${order.version}"`);
        return send(200, order);
      }
      if (request.method !== 'PUT') return send(404);
      const version = request.headers['if-match'];
      if (!version || !/^"[1-9][0-9]*"$/.test(version)) return send(400);
      if (version !== `"${order.version}"`) return send(412);
      const edit = editBody.safeParse(payload);
      if (!edit.success) return send(400);
      const issues = validateEdit(edit.data);
      if (reply?.fault === 'unknownField') issues.push({ field: 'zone', message: 'Check the contact zone.' });
      if (issues.length) return send(422, { issues });
      if (reply?.fault === 'dropBefore') return dropReply(response, 200);
      Object.assign(order, edit.data, { version: order.version + 1 });
      edits.push(structuredClone(order));
      stream.changed(workspace);
      return send(200, order);
    }
    if (receipt) {
      if (request.method !== 'GET') return send(404);
      const visit = records.controls.visits.find(
        item =>
          item.receipt === receipt &&
          item.principal === principal &&
          item.workspace === workspace &&
          item.number === number,
      );
      if (!visit) return send(404);
      if (visit.state === 'pending') response.setHeader('Retry-After', '1');
      return send(200, { receipt, state: visit.state });
    }
    if (request.method !== 'POST') return send(404);
    const id = z.uuid().safeParse(request.headers['idempotency-key']);
    const visit = visitBody.safeParse(payload);
    if (!id.success || !visit.success) return send(400);
    const attempt = records.begin({
      principal,
      workspace: order.workspace,
      number,
      key: id.data,
      note: visit.data.note,
    });
    if (attempt === 'expired') return send(410);
    if (typeof attempt === 'string') return send(409, { code: attempt });
    if (reply?.fault === 'dropBefore') return dropReply(response, 202);
    if (attempt.receipt) return send(202, { receipt: attempt.receipt });
    if (reply?.beforeAccept) {
      attempt.inProgress = true;
      await reply.beforeAccept;
      attempt.inProgress = false;
      if (sessions.get(key) !== principal) return send(401);
      if (revoked.has(`${workspace}/${number}`)) return send(403);
    }
    return send(202, { receipt: records.accept(attempt) });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP');
  const origin = `http://127.0.0.1:${address.port}`;
  const presence = attachPresence(server, origin, (cookies, { principal, workspace, number }) => {
    const key = sessionKey(cookies);
    if (!key || sessions.get(key) !== principal) return 4401;
    if (!canAccess(principal, workspace)) return 4403;
    if (revoked.has(`${workspace}/${number}`)) return 4403;
    if (!orders.some(order => order.workspace === workspace && order.number === number)) return 4403;
    return undefined;
  });
  try {
    await run({
      presence: presence.controls,
      origin,
      requests,
      decisions,
      edits,
      ...records.controls,
      attachments: files.attachments,
      receiving: files.receiving,
      stream: stream.controls,
      diagnostics: diagnostics.controls,
      nextReply: reply => replies.push(reply),
      expire: () => {
        for (const key of sessions.keys()) stream.retire(key);
        sessions.clear();
      },
      revoke: (workspace, number) => {
        revoked.add(`${workspace}/${number}`);
        stream.changed(workspace);
      },
      rename: (workspace, number, title) => {
        const order = orders.find(item => item.workspace === workspace && item.number === number);
        if (!order) throw new Error('Unknown order');
        order.title = title;
        order.version++;
        if (!revoked.has(`${workspace}/${number}`)) stream.changed(workspace);
      },
    });
  } finally {
    presence.close();
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
}
