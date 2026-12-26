import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, createRoute, createRouter, Link } from '@tanstack/react-router';
import { useState } from 'react';

function Counter() {
  const [count, setCount] = useState(0);
  return (
    <main>
      <h1>Session counter</h1>
      <output aria-label="Count">{count}</output>
      <button type="button" onClick={() => setCount(value => value + 1)}>
        Add one
      </button>
      <p>Reload to start again at zero.</p>
    </main>
  );
}

const root = createRootRouteWithContext<{ client: QueryClient }>()({
  notFoundComponent: () => <Link to="/session">Open session counter</Link>,
});
const session = createRoute({ getParentRoute: () => root, path: '/session', component: Counter });

export function createProductRouter(client: QueryClient) {
  return createRouter({ routeTree: root.addChildren([session]), context: { client } });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createProductRouter>;
  }
}
