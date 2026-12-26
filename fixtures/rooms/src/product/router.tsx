import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Link,
  useNavigate,
} from '@tanstack/react-router';
import { useState } from 'react';
import { announceSessionChange, useSessionEvents } from '../platform/session-events';
import { changeMembership, session } from './bookings';
import { type Day, day } from './contract';
import { Schedule } from './schedule';

const path = '/rooms/$building/$date';
function Start() {
  return (
    <main>
      <h1>Rooms</h1>
      <Link to={path} params={{ building: 'quay', date: new Date().toISOString().slice(0, 10) }}>
        See today’s availability
      </Link>
    </main>
  );
}

const root = createRootRouteWithContext<{ client: QueryClient }>()({
  notFoundComponent: Start,
  errorComponent: Start,
});
const home = createRoute({ getParentRoute: () => root, path: '/', component: Start });
const rooms = createRoute({
  getParentRoute: () => root,
  path,
  params: { parse: raw => day.parse(raw) },
  loader: ({ context }) => {
    void context.client.prefetchQuery(session);
  },
  component: Rooms,
});

function Rooms() {
  const place = rooms.useParams();
  const client = useQueryClient();
  const account = useQuery(session);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState(false);
  function check() {
    client.removeQueries({ queryKey: ['availability'] });
    void client.resetQueries({ queryKey: session.queryKey });
  }
  const { hidden } = useSessionEvents('rooms', reason => {
    if (reason === 'resume') void account.refetch();
    else check();
  });
  async function change(name: string | null) {
    setChanging(true);
    setError(false);
    try {
      await changeMembership(name);
    } catch {
      setError(true);
    } finally {
      check();
      announceSessionChange('rooms', name ? 'login' : 'logout');
      setChanging(false);
    }
  }

  const member = account.data?.member;
  return (
    <main>
      <header>
        <strong>Rooms</strong>
        {member && !account.isError && !changing && (
          <button type="button" className="text" onClick={() => void change(null)}>
            Sign out · {member}
          </button>
        )}
      </header>
      {error && <p role="alert">Couldn’t confirm the account change. Check the current member.</p>}
      {changing || account.isPending ? (
        <p role="status">Checking membership…</p>
      ) : account.isError ? (
        <>
          <p role="alert">Couldn’t check your membership.</p>
          <button type="button" onClick={check}>
            Try again
          </button>
        </>
      ) : !member ? (
        <section>
          <h1>Member sign-in</h1>
          <p>Choose your local account to book a room.</p>
          <div className="actions">
            {account.data.choices.map(name => (
              <button key={name} type="button" onClick={() => void change(name)}>
                Sign in as {name}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <div hidden={hidden || account.isFetching}>
          <Picker key={place.date} place={place} />
          <Schedule
            key={[member, place.building, place.date].join('/')}
            day={place}
            member={member}
            check={check}
          />
        </div>
      )}
    </main>
  );
}

function Picker({ place }: { place: Day }) {
  const navigate = useNavigate({ from: path });
  return (
    <>
      <h1>Find a room</h1>
      <div className="picker">
        <nav aria-label="Building">
          {day.shape.building.options.map(building => (
            <Link key={building} to={path} params={{ ...place, building }}>
              {building}
            </Link>
          ))}
        </nav>
        <form
          className="actions"
          onSubmit={event => {
            event.preventDefault();
            const target = day.safeParse({ ...place, date: new FormData(event.currentTarget).get('date') });
            if (target.success) void navigate({ to: path, params: target.data });
          }}
        >
          <label>
            Date <input name="date" type="date" defaultValue={place.date} required />
          </label>
          <button type="submit">Show day</button>
        </form>
      </div>
    </>
  );
}

export function createProductRouter(client: QueryClient) {
  return createRouter({ routeTree: root.addChildren([home, rooms]), context: { client } });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createProductRouter>;
  }
}
