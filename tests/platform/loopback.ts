import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export type LoopbackHandler = (request: IncomingMessage, response: ServerResponse, origin: string) => unknown;

export async function withLoopback(
  handle: LoopbackHandler,
  run: (origin: string, server: Server) => Promise<void>,
  closeUpgrades?: () => void,
) {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP');
    const origin = `http://127.0.0.1:${address.port}`;
    // Node does not await request listeners. Report failure even if the client expects a lost reply.
    const failed = new Promise<never>((_, reject) => {
      server.on('request', async (request, response) => {
        try {
          await handle(request, response, origin);
        } catch (error) {
          response.destroy();
          reject(error);
        }
      });
    });
    await Promise.race([run(origin, server), failed]);
  } finally {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    closeUpgrades?.();
    await closed;
  }
}
