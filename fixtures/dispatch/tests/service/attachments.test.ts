import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { signIn, withDispatch } from './dispatch';

test('only authorized order members can read or attach photos with a valid write request', () =>
  withDispatch(async ({ origin, attachments }) => {
    const url = `${origin}/api/workspaces/north/orders/42/attachments`;
    const body = Buffer.from('89504e470d0a1a0a0001', 'hex');
    const alex = await signIn(origin);
    const blair = await signIn(origin, 'blair');
    const headers = {
      ...alex,
      Origin: origin,
      'X-CSRF': '1',
      'Content-Type': 'image/png',
      'X-Upload-ID': randomUUID(),
    };
    const post = (extra: Record<string, string>) =>
      fetch(url, { method: 'POST', headers: { ...headers, ...extra }, body });
    expect((await post({ Origin: 'https://other.invalid' })).status).toBe(403);
    expect((await post({ 'X-CSRF': '' })).status).toBe(403);
    expect((await post({ 'X-Principal': 'blair' })).status).toBe(401);
    expect((await post(blair)).status).toBe(403);
    expect((await post({ 'Content-Type': 'text/plain' })).status).toBe(415);
    expect(attachments).toHaveLength(0);
    expect((await post({})).status).toBe(200);
    expect((await fetch(url, { headers: blair })).status).toBe(403);
    const result = await fetch(url, { headers: alex });
    expect(await result.json()).toEqual({
      workspace: 'north',
      number: '42',
      items: [{ id: headers['X-Upload-ID'], size: body.length }],
      pending: false,
    });
  }));
