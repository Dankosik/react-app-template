import { type QueryClient, type UseQueryResult, useQuery } from '@tanstack/react-query';
import { createRootRouteWithContext, createRoute, createRouter, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { announceSessionChange, useSessionEvents } from '../platform/session-events';
import { useActions } from './actions';
import { address, openOrder, retireOrders } from './reads';
import { login, logout, type Principal, type Session, sessionQuery } from './session';
import { WorkOrder } from './work-order';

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
  params: { parse: raw => address.parse(raw) },
  loader: ({ context, params }) => openOrder(context.client, params),
  onLeave: ({ context }) => retireOrders(context.client),
  component: OrderRoute,
});

const channel = 'dispatch-session';
const names = { alex: 'Alex', blair: 'Blair' };

function OrderRoute() {
  const { workspace, number } = detail.useParams();
  const session = useQuery({ ...sessionQuery, enabled: false });
  return <Visit key={`${workspace}/${number}`} session={session} />;
}

function Visit({ session }: { session: UseQueryResult<Session | null> }) {
  const { client } = detail.useRouteContext();
  const params = detail.useParams();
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
    openOrder(client, params);
  }
  const hidden = useSessionEvents(channel, reason => {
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
        <p>Choose a local test account to open this work order.</p>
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
  return (
    <main>
      <header>
        <Link to="/">Dispatch</Link>
        <nav aria-label="Workspace">
          {Object.entries({ north: 'North', south: 'South' }).map(([id, label]) => (
            <Link
              key={id}
              to="/workspaces/$workspace/orders/$number"
              params={{ workspace: id, number: params.number }}
            >
              {label}
            </Link>
          ))}
        </nav>
        <button type="button" onClick={() => void changeSession(null)}>
          Sign out
        </button>
      </header>
      {failure && <p role="alert">{failure}</p>}
      <p className="reference">
        {names[principal]} / {params.workspace} / Work order {params.number}
      </p>
      {denied ? (
        <>
          <h1>Access denied</h1>
          <p>Choose another workspace or ask the owner for access.</p>
          <button type="button" onClick={check}>
            Check access
          </button>
        </>
      ) : (
        <WorkOrder
          key={principal}
          params={params}
          principal={principal}
          note={note}
          onEdit={setNote}
          actions={actions.render}
          onLoss={reason => {
            retireOrders(client);
            if (reason === 'expired') {
              client.setQueryData(sessionQuery.queryKey, null);
            } else {
              discard();
              setDenied(true);
            }
          }}
        />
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
