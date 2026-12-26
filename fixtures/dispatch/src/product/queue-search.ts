import { queryOptions } from '@tanstack/react-query';
import * as z from 'zod/mini';
import type { OrderQuery } from './orders';
import { queueViews } from './queue-views';

export const queueScreen = queryOptions({
  queryKey: ['dispatch', 'queue-screen'],
  queryFn: () => import('./queue'),
  staleTime: Infinity,
  retryOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  networkMode: 'always',
});

const viewId = z.string().check(z.refine(id => queueViews.some(view => view.id === id)));

export const queueSearch = z.object({
  page: z.catch(z.optional(z.int().check(z.positive())), undefined),
  prefix: z.catch(z.optional(z.int().check(z.positive(), z.lte(999999999))), undefined),
  priority: z.catch(z.optional(z.enum(['normal', 'urgent'])), undefined),
  sort: z.catch(z.optional(z.enum(['asc', 'desc'])), undefined),
  size: z.catch(z.optional(z.literal(500)), undefined),
  view: z.catch(z.optional(viewId), undefined),
});
export type Search = z.infer<typeof queueSearch>;

export function selectedView(search: Search) {
  return queueViews.find(view => view.id === search.view);
}

export function queueRequest(search: Search): OrderQuery {
  const { page = 1, prefix, priority, sort } = search;
  return {
    page,
    size: selectedView(search)?.size ?? search.size ?? 25,
    ...(prefix && { prefix: String(prefix) }),
    ...(priority && { priority }),
    ...(sort && { sort }),
  };
}
