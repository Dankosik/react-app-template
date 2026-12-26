import type { ServerResponse } from 'node:http';

export function orderStream() {
  const connections = new Map<ServerResponse, { workspace: string; session: string }>();
  const revisions = new Map<string, number>();
  function replay(workspace: string, revision: number) {
    for (const [response, scope] of connections) {
      if (workspace === scope.workspace) response.write(`event: orders-changed\ndata: ${revision}\n\n`);
    }
  }
  const controls = {
    available: true,
    active: () => Array.from(connections.values(), item => item.workspace),
    disconnect() {
      for (const response of connections.keys()) response.destroy();
    },
    replay,
  };
  return {
    controls,
    connect(response: ServerResponse, workspace: string, session: string) {
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
      });
      connections.set(response, { workspace, session });
      response.on('close', () => connections.delete(response));
      response.write('retry: 1000\n\n');
    },
    changed(workspace: string) {
      const revision = (revisions.get(workspace) ?? 0) + 1;
      revisions.set(workspace, revision);
      replay(workspace, revision);
    },
    retire(session: string) {
      for (const [response, scope] of connections) {
        if (scope.session === session) {
          connections.delete(response);
          response.end();
        }
      }
    },
  };
}
