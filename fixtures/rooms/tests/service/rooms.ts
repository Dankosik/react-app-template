import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, get } from 'node:http';
import { json } from 'node:stream/consumers';
import { z } from 'zod';
import { day, type Proposal, proposal, type Reservation, sameSlot } from '../../src/product/contract';

const buildings = {
  quay: [
    { name: 'Tern', seats: 4 },
    { name: 'Osprey', seats: 8 },
    { name: 'Heron', seats: 12 },
  ],
  grove: [
    { name: 'Elm', seats: 3 },
    { name: 'Willow', seats: 6 },
  ],
};
const times = ['09:00', '11:00', '14:00', '16:00'];
const members = ['Ira', 'Mina'];
const cookie = '__Host-rooms=';
type Decision = { status: 200; body: Reservation } | { status: 409; body: { code: 'taken' | 'changed' } };

export type Rooms = {
  origin: string;
  records: Reservation[];
  commits: Reservation[];
  attempts: { member: string; input: Proposal; status: number; replay: boolean }[];
  loseNextReply: boolean;
  failNextRead: boolean;
};

export async function withRooms(run: (rooms: Rooms) => Promise<void>, staticOrigin?: string) {
  const sessions = new Map<string, string>();
  const receipts = new Map<string, { payload: string; decision: Decision }>();
  const records: Reservation[] = [];
  const commits: Reservation[] = [];
  const server = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url ?? '/', origin);
    const post = request.method === 'POST';
    if (!pathname.startsWith('/api/')) {
      if (!staticOrigin || request.method !== 'GET') return response.writeHead(404).end();
      const upstream = get(
        staticOrigin,
        { path: pathname, headers: { accept: request.headers.accept ?? '*/*' } },
        asset => {
          response.writeHead(asset.statusCode ?? 502, asset.headers);
          asset.pipe(response);
        },
      );
      upstream.on('error', () => response.destroy());
      response.on('close', () => upstream.destroy());
      return;
    }
    function send(status: number, body?: object) {
      response.writeHead(status, {
        'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json',
        'Cache-Control': 'no-store',
      });
      response.end(JSON.stringify(body));
    }
    const headers = request.headers;
    if (
      post &&
      (headers.origin !== origin ||
        headers['x-rooms'] !== '1' ||
        (headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin'))
    )
      return send(403);
    const input =
      post && pathname === '/api/reservations' && headers['content-type'] === 'application/json'
        ? proposal.safeParse(await json(request).catch(() => null))
        : null;
    const token = headers.cookie?.split(/;\s*/).find(value => value.startsWith(cookie)) ?? '';
    const member = sessions.get(token);
    const expected = headers['x-member'];
    if (pathname === '/api/membership') {
      if (request.method === 'GET')
        return send(200, { member: member ?? null, choices: member ? [] : members });
      if (!post || typeof expected !== 'string' || (expected && !members.includes(expected)))
        return send(400);
      sessions.delete(token);
      const next = cookie + (expected ? randomUUID() : '');
      if (expected) sessions.set(next, expected);
      response.setHeader(
        'Set-Cookie',
        `${next}; Secure; HttpOnly; SameSite=Strict; Path=/${expected ? '' : '; Max-Age=0'}`,
      );
      return send(204);
    }
    if (!member || member !== expected) return send(401, { code: 'session' });
    if (pathname === '/api/availability' && request.method === 'GET') {
      const query = day.safeParse(Object.fromEntries(searchParams));
      if (!query.success) return send(400);
      if (rooms.failNextRead) {
        rooms.failNextRead = false;
        return send(503, { code: 'offline' });
      }
      const { building, date } = query.data;
      const booked = records.filter(row => row.building === building && row.date === date);
      return send(200, {
        building,
        date,
        mine: booked.find(row => row.member === member) ?? null,
        rooms: buildings[building].map(room => ({
          ...room,
          times: times.map(time => ({
            time,
            available: !booked.some(row => sameSlot(row, { room: room.name, time })),
          })),
        })),
      });
    }
    if (pathname !== '/api/reservations' || !post) return send(404);
    const key = z.uuid().safeParse(headers['idempotency-key']);
    if (!key.success || !input?.success) return send(400);
    const choice = input.data;
    const { building, date, room, time, revision } = choice;
    if (!buildings[building].some(row => row.name === room) || !times.includes(time)) return send(400);
    const id = `${member}/${key.data}`;
    const previous = receipts.get(id);
    const payload = JSON.stringify(choice);
    if (previous && previous.payload !== payload) return send(409, { code: 'mismatch' });

    // Check both the slot and the member's prior booking before releasing anything.
    // No yield between checking, committing and binding the decision to the key.
    function adjudicate(owner: string): Decision {
      const current = records.findIndex(
        row => row.building === building && row.date === date && row.member === owner,
      );
      if ((records[current]?.revision ?? 0) !== revision) return { status: 409, body: { code: 'changed' } };
      if (records.some(row => row.building === building && row.date === date && sameSlot(row, choice))) {
        return { status: 409, body: { code: 'taken' } };
      }
      const confirmed = { ...choice, member: owner, revision: revision + 1 };
      records[current < 0 ? records.length : current] = confirmed;
      commits.push(confirmed);
      return { status: 200, body: confirmed };
    }
    const decision = previous?.decision ?? adjudicate(member);
    receipts.set(id, { payload, decision });
    rooms.attempts.push({ member, input: choice, status: decision.status, replay: !!previous });
    if (rooms.loseNextReply) {
      rooms.loseNextReply = false;
      response.writeHead(decision.status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      response.write('{', () => response.destroy());
      return;
    }
    send(decision.status, decision.body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP');
  const origin = `http://127.0.0.1:${address.port}`;
  const rooms: Rooms = { origin, records, commits, attempts: [], loseNextReply: false, failNextRead: false };
  try {
    await run(rooms);
  } finally {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
}
