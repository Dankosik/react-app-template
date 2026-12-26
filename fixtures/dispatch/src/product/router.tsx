import { type QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import { createRootRouteWithContext, createRoute, createRouter, Link } from '@tanstack/react-router';
import { z } from 'zod';
import { readJson } from '../platform/read-json';

const params = z.object({
  workspace: z.string().regex(/^[a-z]+$/),
  number: z.string().regex(/^[1-9][0-9]*$/),
});

function orderQuery({ workspace, number }: z.infer<typeof params>) {
  const order = z.object({
    workspace: z.literal(workspace),
    number: z.literal(number),
    title: z.string().min(1),
    location: z.string().min(1),
  });
  return queryOptions({
    queryKey: ['order', workspace, number],
    staleTime: Infinity, // These public orders are immutable for the life of this application.
    retryOnMount: false,
    queryFn: ({ signal }) =>
      readJson(`/api/workspaces/${workspace}/orders/${number}`, order.parse, { signal, timeoutMs: 10000 }),
  });
}

function Start({ title }: { title: string }) {
  return (
    <main>
      <h1>{title}</h1>
      <Link to="/workspaces/$workspace/orders/$number" params={{ workspace: 'north', number: '42' }}>
        Open North work order 42
      </Link>
    </main>
  );
}

const root = createRootRouteWithContext<{ client: QueryClient }>()({
  notFoundComponent: () => <Start title="Page not found" />,
  errorComponent: () => <Start title="Couldn’t open this link" />,
});
const home = createRoute({
  getParentRoute: () => root,
  path: '/',
  component: () => <Start title="Dispatch" />,
});
const detail = createRoute({
  getParentRoute: () => root,
  path: '/workspaces/$workspace/orders/$number',
  params: { parse: raw => params.parse(raw) },
  loader: ({ context, params }) => {
    void context.client.prefetchQuery(orderQuery(params));
  },
  component: WorkOrder,
});

function WorkOrder() {
  const { workspace, number } = detail.useParams();
  const order = useQuery(orderQuery({ workspace, number }));
  return (
    <main>
      <header>
        <strong>Dispatch</strong>
        <nav aria-label="Workspace">
          {Object.entries({ north: 'North', south: 'South' }).map(([id, label]) => (
            <Link key={id} to="/workspaces/$workspace/orders/$number" params={{ workspace: id, number }}>
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <p className="reference">
        {workspace} / Work order {number}
      </p>
      {order.data ? (
        <>
          <h1>{order.data.title}</h1>
          <p>Location · {order.data.location}</p>
        </>
      ) : order.isError ? (
        <>
          <p role="alert">Couldn’t load the work order.</p>
          <button type="button" onClick={() => void order.refetch()}>
            Try again
          </button>
        </>
      ) : (
        <p role="status">Loading work order {number}…</p>
      )}
    </main>
  );
}

export function createProductRouter(client: QueryClient) {
  return createRouter({
    routeTree: root.addChildren([home, detail]),
    context: { client },
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createProductRouter>;
  }
}
