import { type QueryClient, useQuery } from '@tanstack/react-query';
import { createRootRouteWithContext, createRoute, createRouter, Link, Outlet } from '@tanstack/react-router';
import { useState } from 'react';
import { announceSessionChange, useSessionEvents } from '../platform/session-events';
import { useActions } from './actions';
import { Queue, queueRequest, queueSearch } from './queue';
import { address, openVisit, retireOrders, type Target } from './reads';
import { login, logout, type Principal, sessionQuery } from './session';
import { WorkOrder } from './work-order';

function Start({ title }: { title: string }) {
  return (
    <main>
      <h1>{title}</h1>
      <p>
        <Link to="/workspaces/$workspace/orders" params={{ workspace: 'north' }}>
          Open North queue
        </Link>
      </p>
      <Link to="/workspaces/$workspace/orders/$number" params={{ workspace: 'north', number: '42' }}>
        Open North work order 42
      </Link>
    </main>
  );
}

const root = createRootRouteWithContext<{
  client: QueryClient;
  returnFocus: { current?: { href: string; number: string; principal: Principal } };
}>()({
  notFoundComponent: () => <Start title="Page not found" />,
  errorComponent: () => <Start title="Couldn’t open this link" />,
});
const home = createRoute({
  getParentRoute: () => root,
  path: '/',
  component: () => <Start title="Dispatch" />,
});
function SessionBoundary() {
  // Keep the loader's check alive across sibling unmounts. Each visit reads
  // the current cache itself, even before observer notifications flush.
  useQuery({ ...sessionQuery, enabled: false, notifyOnChangeProps: [] });
  return <Outlet />;
}

const protectedArea = createRoute({
  getParentRoute: () => root,
  id: 'protected',
  component: SessionBoundary,
  onLeave: ({ context }) => {
    retireOrders(context.client);
    delete context.returnFocus.current;
  },
});
const queue = createRoute({
  getParentRoute: () => protectedArea,
  path: '/workspaces/$workspace/orders',
  params: { parse: raw => address.pick({ workspace: true }).parse(raw) },
  validateSearch: raw => queueSearch.parse(raw),
  loaderDeps: ({ search }) => queueRequest(search),
  loader: ({ context, params, deps, cause }) =>
    openVisit(context.client, { ...params, query: deps }, cause === 'stay'),
  component: QueueRoute,
});
const detail = createRoute({
  getParentRoute: () => protectedArea,
  path: '/workspaces/$workspace/orders/$number',
  params: { parse: raw => address.parse(raw) },
  loader: ({ context, params }) => openVisit(context.client, params),
  component: OrderRoute,
});

const channel = 'dispatch-session';
const names = { alex: 'Alex', blair: 'Blair' };

function OrderRoute() {
  const { workspace, number } = detail.useParams();
  return <Visit key={`${workspace}/${number}`} params={{ workspace, number }} />;
}

function QueueRoute() {
  const { workspace } = queue.useParams();
  const query = queue.useLoaderDeps();
  return <Visit key={workspace} params={{ workspace, query }} />;
}

function Visit({ params }: { params: Target }) {
  const session = useQuery({ ...sessionQuery, enabled: false });
  const { client, returnFocus } = protectedArea.useRouteContext();
  const [owner, setOwner] = useState<Principal>();
  const [note, setNote] = useState('');
  const actions = useActions();
  function discard() {
    setNote('');
    actions.clear();
  }
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const [denied, setDenied] = useState(false);
  function check() {
    setDenied(false);
    openVisit(client, params);
  }
  const hidden = useSessionEvents(channel, reason => {
    if (reason !== 'resume') delete returnFocus.current;
    if (reason === 'logout') discard();
    if (reason !== 'resume') setPending(false);
    setFailure('');
    check();
  });
  const principal = session.data?.principal;
  // Keep the previous owner through expiry. Only an authorized detail can render its drafts.
  if (principal && owner !== principal) {
    setOwner(principal);
    discard();
  }

  async function changeSession(target: Principal | null) {
    delete returnFocus.current;
    setPending(true);
    setFailure('');
    retireOrders(client);
    try {
      if (target) {
        await login(target);
      } else if (principal) {
        await logout(principal);
        discard();
      }
      // The active route in every tab performs its own lookup, including this one.
      announceSessionChange(channel, target ? 'login' : 'logout');
    } catch {
      setFailure(target ? 'Couldn’t confirm sign-in.' : 'Couldn’t confirm sign-out.');
      check();
      setPending(false);
    }
  }

  if (hidden || pending || session.isPending || session.isFetching) {
    return (
      <main>
        <p role="status">Checking session…</p>
      </main>
    );
  }
  if (session.isError) {
    return (
      <main>
        <p role="alert">{failure} Couldn’t check your session.</p>
        <button type="button" onClick={check}>
          Try again
        </button>
      </main>
    );
  }
  if (!principal) {
    return (
      <main>
        <Link to="/">Dispatch</Link>
        <h1>Sign in</h1>
        <p>Choose a local test account to open Dispatch.</p>
        {failure && <p role="alert">{failure}</p>}
        <div className="actions">
          <button type="button" onClick={() => void changeSession('alex')}>
            Sign in as Alex
          </button>
          <button type="button" onClick={() => void changeSession('blair')}>
            Sign in as Blair
          </button>
        </div>
      </main>
    );
  }
  function onLoss(reason: 'expired' | 'denied') {
    delete returnFocus.current;
    retireOrders(client);
    if (reason === 'expired') {
      client.setQueryData(sessionQuery.queryKey, null);
    } else {
      discard();
      setDenied(true);
    }
  }
  return (
    <main>
      <header>
        <Link to="/">Dispatch</Link>
        <nav aria-label="Workspace">
          {Object.entries({ north: 'North', south: 'South' }).map(([id, label]) =>
            'number' in params ? (
              <Link
                key={id}
                to="/workspaces/$workspace/orders/$number"
                params={{ workspace: id, number: params.number }}
              >
                {label}
              </Link>
            ) : (
              <Link
                key={id}
                to="/workspaces/$workspace/orders"
                params={{ workspace: id }}
                search={previous => ({ ...previous, page: undefined })}
              >
                {label}
              </Link>
            ),
          )}
        </nav>
        <button type="button" onClick={() => void changeSession(null)}>
          Sign out
        </button>
      </header>
      {failure && <p role="alert">{failure}</p>}
      <p className="reference">
        {names[principal]} / {params.workspace} /{' '}
        {'number' in params ? `Work order ${params.number}` : 'Queue'}
      </p>
      {denied ? (
        <>
          <h1>Access denied</h1>
          <p>Choose another workspace or ask the owner for access.</p>
          <button type="button" onClick={check}>
            Check access
          </button>
        </>
      ) : 'query' in params ? (
        <Queue
          key={principal}
          principal={principal}
          workspace={params.workspace}
          query={params.query}
          onLoss={onLoss}
        />
      ) : (
        <WorkOrder
          key={principal}
          params={params}
          principal={principal}
          note={note}
          onEdit={setNote}
          actions={actions.render}
          onLoss={onLoss}
        />
      )}
    </main>
  );
}

export function createProductRouter(client: QueryClient) {
  return createRouter({
    routeTree: root.addChildren([home, protectedArea.addChildren([queue, detail])]),
    context: { client, returnFocus: {} },
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createProductRouter>;
  }
}
