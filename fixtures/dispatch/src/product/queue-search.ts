import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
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

export const queueSearch = z.object({
  page: z.int().positive().optional().catch(undefined),
  prefix: z.int().positive().max(999999999).optional().catch(undefined),
  priority: z.enum(['normal', 'urgent']).optional().catch(undefined),
  sort: z.enum(['asc', 'desc']).optional().catch(undefined),
  size: z.literal(500).optional().catch(undefined),
  view: z
    .string()
    .refine(id => queueViews.some(view => view.id === id))
    .optional()
    .catch(undefined),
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
