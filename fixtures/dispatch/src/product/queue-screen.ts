import { queryOptions } from '@tanstack/react-query';

export const queueScreen = queryOptions({
  queryKey: ['dispatch', 'queue-screen'],
  queryFn: () => import('./queue'),
  staleTime: Infinity,
  retryOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  networkMode: 'always',
});
