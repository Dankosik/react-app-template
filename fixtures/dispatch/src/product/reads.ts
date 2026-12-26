import { type QueryClient, queryOptions } from '@tanstack/react-query';
import * as z from 'zod/mini';
import { listOrders, type OrderQuery, readOrder } from './orders';
import { type Principal, sessionQuery } from './session';

export const address = z.object({
  workspace: z.string().check(z.regex(/^[a-z]+$/)),
  number: z.string().check(z.regex(/^[1-9][0-9]*$/)),
});
export const workspaceParams = z.pick(address, { workspace: true });
export type Address = z.infer<typeof address>;

const orders = ['orders'] as const;
const visit = { staleTime: Infinity, retryOnMount: false };

export function queueQuery(principal: Principal, workspace: string, query: OrderQuery) {
  return queryOptions({
    ...visit,
    queryKey: [...orders, principal, workspace, 'queue', query],
    queryFn: ({ signal }) => listOrders({ workspace }, { signal, principal }, query),
  });
}

export function orderQueries(principal: Principal, params: Address) {
  const { workspace, number } = params;
  const scope = [...orders, principal, workspace] as const;
  return {
    scope,
    detail: queryOptions({
      ...visit,
      queryKey: [...scope, number],
      queryFn: ({ signal }) => readOrder(params, { signal, principal }),
    }),
    collection: queueQuery(principal, workspace, {}),
  };
}

export function retireOrders(client: QueryClient) {
  client.removeQueries({ queryKey: orders });
}

export type Target = Address | { workspace: string; query: OrderQuery };

export function openVisit(client: QueryClient, params: Target, staying = false) {
  // Paging inside one authorized workspace must not tear down the search form.
  const active = client.getQueryData(sessionQuery.queryKey);
  if (
    staying &&
    active &&
    'query' in params &&
    client
      .getQueryCache()
      .find({ queryKey: [...orders, active.principal, params.workspace, 'queue'], exact: false })
  ) {
    client.removeQueries({ queryKey: orders, type: 'inactive' });
    void client.prefetchQuery(queueQuery(active.principal, params.workspace, params.query));
    return;
  }
  retireOrders(client);
  // The disabled session observer displays this explicit lookup, including failure.
  void client.resetQueries({ queryKey: sessionQuery.queryKey });
  void client.fetchQuery(sessionQuery).then(
    session => {
      if (!session || client.getQueryData(sessionQuery.queryKey) !== session) return;
      if ('query' in params) {
        void client.prefetchQuery(queueQuery(session.principal, params.workspace, params.query));
        return;
      }
      const queries = orderQueries(session.principal, params);
      void client.prefetchQuery(queries.detail);
      void client.prefetchQuery(queries.collection);
    },
    () => {
      // The session query owns the error and the screen offers retry.
    },
  );
}
