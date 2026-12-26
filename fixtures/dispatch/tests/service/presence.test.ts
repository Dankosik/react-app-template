import { once } from 'node:events';
import { expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { signIn, withDispatch } from './dispatch';

test('a valid cookie cannot join from a foreign origin and teardown closes active sockets', async () => {
  let closed: Promise<unknown> | undefined;
  await withDispatch(async ({ origin, presence }) => {
    const url = `${origin}/api/presence`;
    const headers = await signIn(origin);
    const foreign = new WebSocket(url, { headers, origin: 'https://other.invalid' });
    await expect(once(foreign, 'open')).rejects.toThrow();
    expect(presence.attempts).toBe(0);
    const valid = new WebSocket(url, { headers, origin });
    await once(valid, 'open');
    closed = once(valid, 'close');
    valid.send(JSON.stringify({ workspace: 'south', number: '42', principal: 'alex' }));
    const [frame] = await once(valid, 'message');
    expect(JSON.parse(frame.toString())).toEqual({ workspace: 'south', number: '42', viewers: ['alex'] });
    expect(presence.connections).toBe(1);
  });
  expect(closed).toBeDefined();
  await closed;
});
