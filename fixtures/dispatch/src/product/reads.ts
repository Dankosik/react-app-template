import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { listOrders, readOrder } from './orders';
import { type Principal, sessionQuery } from './session';

export const address = z.object({
  workspace: z.string().regex(/^[a-z]+$/),
  number: z.string().regex(/^[1-9][0-9]*$/),
});
export type Address = z.infer<typeof address>;

const orders = ['orders'] as const;

export function orderQueries(principal: Principal, params: Address) {
  const { workspace, number } = params;
  const scope = [...orders, principal, workspace] as const;
  // Only fresh for this visit. Navigation, resumption and auth changes retire the entire scope.
  const visit = { staleTime: Infinity, retryOnMount: false };
  return {
    detail: queryOptions({
      ...visit,
      queryKey: [...scope, number],
      queryFn: ({ signal }) => readOrder(params, { signal, principal }),
    }),
    collection: queryOptions({
      ...visit,
      queryKey: scope,
      queryFn: ({ signal }) => listOrders({ workspace }, { signal, principal }),
    }),
  };
}

export function retireOrders(client: QueryClient) {
  client.removeQueries({ queryKey: orders });
}

export function openOrder(client: QueryClient, params: Address) {
  retireOrders(client);
  // The disabled session observer displays this explicit lookup, including failure.
  void client.resetQueries({ queryKey: sessionQuery.queryKey });
  void client.fetchQuery(sessionQuery).then(
    session => {
      if (!session || client.getQueryData(sessionQuery.queryKey) !== session) return;
      const queries = orderQueries(session.principal, params);
      void client.prefetchQuery(queries.detail);
      void client.prefetchQuery(queries.collection);
    },
    () => {
      // The session query owns the error and the screen offers retry.
    },
  );
}
