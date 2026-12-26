import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { withRooms } from './rooms';

async function login(origin: string, name: string) {
  const headers = { Origin: origin, 'X-Rooms': '1', 'X-Member': name };
  const reply = await fetch(`${origin}/api/membership`, { method: 'POST', headers });
  const cookie = reply.headers.get('set-cookie')?.split(';')[0];
  if (!cookie || reply.status !== 204) throw new Error('Login failed');
  return { ...headers, Cookie: cookie };
}

test('simultaneous arrivals can produce only one booking', async () => {
  await withRooms(async ({ origin, commits, records }) => {
    const accounts = await Promise.all(['Ira', 'Mina'].map(name => login(origin, name)));
    const replies = await Promise.all(
      accounts.map(headers =>
        fetch(`${origin}/api/reservations`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
          body: JSON.stringify({
            building: 'grove',
            date: '2030-07-12',
            room: 'Elm',
            time: '16:00',
            revision: 0,
          }),
        }),
      ),
    );
    expect(replies.map(response => response.status).sort()).toEqual([200, 409]);
    expect(commits).toHaveLength(1);
    expect(records).toEqual([await replies.find(response => response.status === 200)?.json()]);
  });
});

test('authorization, key binding and stale revisions are independent service decisions', async () => {
  await withRooms(async ({ origin, records, commits }) => {
    const session = await login(origin, 'Ira');
    const key = randomUUID();
    const proposal = { building: 'quay', date: '2030-07-12', room: 'Tern', time: '11:00', revision: 0 };
    function send(time: string, headers: Record<string, string> = {}) {
      return fetch(`${origin}/api/reservations`, {
        method: 'POST',
        headers: { ...session, 'Content-Type': 'application/json', 'Idempotency-Key': key, ...headers },
        body: JSON.stringify({ ...proposal, time }),
      });
    }
    expect((await send('11:00', { Cookie: '' })).status).toBe(401);
    expect((await send('11:00', { 'X-Member': 'Mina' })).status).toBe(401);
    expect((await send('11:00', { 'X-Rooms': '' })).status).toBe(403);
    expect((await send('11:00')).status).toBe(200);
    const changed = await send('14:00');
    expect(changed.status).toBe(409);
    expect(await changed.json()).toEqual({ code: 'mismatch' });
    const stale = await send('14:00', { 'Idempotency-Key': randomUUID() });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ code: 'changed' });
    expect(records).toEqual([{ ...proposal, revision: 1, member: 'Ira' }]);
    expect(commits).toHaveLength(1);
  });
});
