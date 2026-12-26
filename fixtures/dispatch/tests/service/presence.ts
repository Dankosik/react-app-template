import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';

const join = z.strictObject({
  workspace: z.string().regex(/^[a-z]+$/),
  number: z.string().regex(/^[1-9][0-9]*$/),
  principal: z.enum(['alex', 'blair']),
});
type Member = z.infer<typeof join>;
type Authorize = (cookies: string | undefined, member: Member) => 4401 | 4403 | undefined;

export function attachPresence(server: Server, origin: string, authorize: Authorize) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 512 });
  const members = new Map<WebSocket, Member>();
  let attempts = 0;

  function sameRoom(a: Member, b: Member) {
    return a.workspace === b.workspace && a.number === b.number;
  }

  server.on('upgrade', (request, socket, head) => {
    if (request.url !== '/api/presence' || request.headers.origin !== origin) {
      socket.destroy();
      return;
    }
    attempts++;
    sockets.handleUpgrade(request, socket, head, client => {
      const expiry = setTimeout(() => client.terminate(), 3000);
      client.on('error', () => client.terminate());
      client.on('close', () => {
        clearTimeout(expiry);
        members.delete(client);
      });
      client.on('message', (frame, binary) => {
        if (client.readyState !== WebSocket.OPEN) return;
        if (binary) return client.close(1003);
        let value: unknown;
        try {
          value = JSON.parse(frame.toString());
        } catch {
          return client.close(1007);
        }
        const result = join.safeParse(value);
        if (!result.success) return client.close(1008);
        const member = result.data;
        const refusal = authorize(request.headers.cookie, member);
        if (refusal) return client.close(refusal);
        const previous = members.get(client);
        if (previous && !sameRoom(previous, member)) return client.close(1008);

        expiry.refresh();
        members.set(client, member);
        // Every renewal gets a fresh authorized snapshot. Multiple tabs count once.
        const viewers = new Set<Member['principal']>();
        for (const [peer, other] of members) {
          if (peer.readyState === WebSocket.OPEN && sameRoom(member, other)) viewers.add(other.principal);
        }
        const { workspace, number } = member;
        client.send(JSON.stringify({ workspace, number, viewers: [...viewers].sort() }));
      });
    });
  });

  return {
    controls: {
      get connections() {
        return sockets.clients.size;
      },
      get attempts() {
        return attempts;
      },
      socket(principal: Member['principal']) {
        for (const [client, member] of members) if (member.principal === principal) return client;
        throw new Error('Expected a joined viewer');
      },
      interrupt(principal: Member['principal']) {
        this.socket(principal).terminate();
      },
    },
    close() {
      for (const client of sockets.clients) client.terminate();
      sockets.close();
    },
  };
}
