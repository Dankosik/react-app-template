import createClient from 'openapi-fetch';
import * as z from 'zod/mini';
import { ApiRequestError, requestApi } from '../platform/request-api';
import type { components, operations, paths } from './dispatch';

export const client = createClient<paths>({
  headers: { Accept: 'application/json, application/problem+json' },
  cache: 'no-store',
  redirect: 'error',
});

export type Order = components['schemas']['Order'];
export type OrderQuery = NonNullable<operations['listOrders']['parameters']['query']>;
type Options = { signal: AbortSignal; principal: components['schemas']['Principal']; baseUrl?: string };

const minute = z.iso.time({ precision: -1 });
const contactWindow = z
  .object({ id: z.string().check(z.minLength(1)), start: minute, end: minute })
  .check(z.refine(({ start, end }) => start < end));

export function order(workspace: string, number?: string) {
  return z.object({
    workspace: z.literal(workspace),
    number: number === undefined ? z.string().check(z.regex(/^[1-9][0-9]*$/)) : z.literal(number),
    title: z.string().check(z.regex(/\S/)),
    location: z.string().check(z.minLength(1)),
    version: z.int().check(z.positive()),
    priority: z.enum(['normal', 'urgent']),
    windows: z
      .array(contactWindow)
      .check(z.refine(rows => new Set(rows.map(row => row.id)).size === rows.length)),
  });
}

type Responses = operations['getOrder']['responses'] | operations['listOrders']['responses'];
const problems = {
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not_found',
  503: 'service_unavailable',
} as const satisfies {
  [Status in Exclude<keyof Responses, 200>]: Responses[Status]['content']['application/problem+json']['code'];
};
export const problemBody = z.object({ status: z.number(), code: z.string(), title: z.string() });

class OrderProblem extends Error {
  constructor(readonly code: (typeof problems)[keyof typeof problems]) {
    super(code);
  }
}

export function problem(status: number, body: unknown, operation?: (code: string) => Error | undefined) {
  const parsed = problemBody.safeParse(body);
  if (!parsed.success || parsed.data.status !== status) return;
  for (const [httpStatus, code] of Object.entries(problems)) {
    if (Number(httpStatus) === status && parsed.data.code === code) return new OrderProblem(code);
  }
  return operation?.(parsed.data.code);
}

export function orderFailure(error: unknown) {
  if (error instanceof OrderProblem) return error.code;
  return error instanceof ApiRequestError ? error.kind : 'unexpected';
}

export function accessLoss(...reasons: (string | undefined)[]) {
  if (reasons.includes('unauthenticated')) return 'expired';
  if (reasons.includes('forbidden')) return 'denied';
  return undefined;
}

export function readOrder(
  path: operations['getOrder']['parameters']['path'],
  { signal, principal, baseUrl = '' }: Options,
) {
  return requestApi(
    signal =>
      client.GET('/api/workspaces/{workspace}/orders/{number}', {
        baseUrl,
        signal,
        params: { path, header: { 'X-Principal': principal } },
      }),
    order(path.workspace, path.number).parse,
    { signal, timeoutMs: 10000, problem },
  );
}

export function listOrders(
  path: operations['listOrders']['parameters']['path'],
  { signal, principal, baseUrl = '' }: Options,
  query: OrderQuery = {},
) {
  const { page = 1, size = 25, prefix, priority } = query;
  const result = z
    .object({
      items: z.array(order(path.workspace)).check(z.maxLength(size)),
      total: z.int().check(z.nonnegative()),
      available: z.int().check(z.nonnegative()),
    })
    .check(
      z.refine(({ items, total, available }) => {
        const remaining = total - (page - 1) * size;
        return (
          total <= available &&
          (prefix !== undefined || priority !== undefined || total === available) &&
          items.length === Math.max(0, Math.min(size, remaining)) &&
          new Set(items.map(item => item.number)).size === items.length &&
          items.every(
            item => (!prefix || item.number.startsWith(prefix)) && (!priority || item.priority === priority),
          )
        );
      }),
    );
  return requestApi(
    signal =>
      client.GET('/api/workspaces/{workspace}/orders', {
        baseUrl,
        signal,
        params: { path, query, header: { 'X-Principal': principal } },
      }),
    result.parse,
    { signal, timeoutMs: 10000, problem },
  );
}
