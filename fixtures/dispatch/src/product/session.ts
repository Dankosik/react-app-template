import { queryOptions } from '@tanstack/react-query';
import * as z from 'zod/mini';
import { requestWithSession } from '../platform/browser-session';

const session = z.object({ principal: z.enum(['alex', 'blair']) });
const anonymous = z.object({ status: z.literal(401), code: z.literal('unauthenticated'), title: z.string() });
export type Session = z.infer<typeof session>;
export type Principal = Session['principal'];

const timeoutMs = 10000;

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  staleTime: Infinity,
  retry: false,
  retryOnMount: false,
  refetchOnMount: false,
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,
  queryFn: ({ signal }) =>
    requestWithSession('/auth/session', { method: 'GET', signal, timeoutMs }, (status, body) => {
      if (status === 401 && anonymous.safeParse(body).success) return null;
      if (status !== 200) throw new Error('Session unavailable');
      return session.parse(body);
    }),
});

function change(principal: Principal) {
  return { method: 'POST' as const, timeoutMs, headers: { 'X-CSRF': '1', 'X-Principal': principal } };
}

export function login(principal: Principal) {
  return requestWithSession('/auth/login', change(principal), (status, body) => {
    if (status !== 200) throw new Error('Sign-in failed');
    const current = session.parse(body);
    if (current.principal !== principal) throw new Error('Unexpected account');
    return current;
  });
}

export function logout(principal: Principal) {
  return requestWithSession('/auth/logout', change(principal), status => {
    if (status !== 204) throw new Error('Sign-out failed');
  });
}
