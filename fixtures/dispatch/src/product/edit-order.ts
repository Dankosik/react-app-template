import type { QueryClient } from '@tanstack/react-query';
import * as z from 'zod/mini';
import type { FormProblem } from '../platform/form-problems';
import { requestApi } from '../platform/request-api';
import type { components } from './dispatch';
import { client, type Order, order, orderFailure, problem, problemBody } from './orders';
import { orderQueries } from './reads';
import type { OrderActions } from './work-order';

export type Edit = components['schemas']['EditOrder'];

export function matches(order: Order, draft: Edit) {
  return (
    order.title === draft.title &&
    order.priority === draft.priority &&
    order.windows.length === draft.windows.length &&
    order.windows.every(
      ({ start, end }, index) => start === draft.windows[index]?.start && end === draft.windows[index]?.end,
    )
  );
}

export function validate(edit: Edit) {
  const issues: FormProblem[] = [];
  if (!edit.title.trim()) issues.push({ control: 'title', message: 'Enter a title.' });
  for (const { id, start, end } of edit.windows) {
    if (!start) issues.push({ control: `start/${id}`, message: 'Enter a start time.' });
    if (!end || end <= start)
      issues.push({ control: `end/${id}`, message: 'Choose a time after the start.' });
  }
  return issues;
}

const validation = z.extend(problemBody, {
  code: z.literal('validation'),
  issues: z
    .array(z.object({ field: z.string(), row: z.optional(z.string()), message: z.string() }))
    .check(z.minLength(1)),
});

export class EditProblem extends Error {
  constructor(readonly issues: FormProblem[]) {
    super('Edit rejected');
  }
}

export class Conflict extends Error {}

function editProblem(status: number, body: unknown, edit: Edit) {
  const result = problemBody.safeParse(body);
  if (!result.success || result.data.status !== status) return;
  if (status === 412 && result.data.code === 'stale_version') return new Conflict();
  if (status === 400 && result.data.code === 'invalid_request')
    return new EditProblem([{ message: 'The service rejected this edit. Check the order details.' }]);
  if (status !== 422) return problem(status, body);
  const rejected = validation.safeParse(body);
  if (!rejected.success) return;
  return new EditProblem(
    rejected.data.issues.map(({ field, row }) => {
      if (field === 'title' && !row) return { control: 'title', message: 'Enter a title.' };
      if (edit.windows.some(window => window.id === row)) {
        if (field === 'start') return { control: `start/${row}`, message: 'Start at or after 08:00.' };
        if (field === 'end') return { control: `end/${row}`, message: 'Choose a time after the start.' };
      }
      return { message: 'The service rejected another field. Check the order details.' };
    }),
  );
}

export async function saveOrder(
  cache: QueryClient,
  { principal, order: { workspace, number }, onLoss }: OrderActions,
  version: number,
  body: Edit,
) {
  const path = { workspace, number };
  const { detail, scope } = orderQueries(principal, path);
  const original = cache.getQueryCache().find(detail);
  // Closing an editor keeps the scope. A session transition or navigation retires it.
  const authorized = () => original && cache.getQueryCache().find(detail) === original;
  const confirmation = order(workspace, number).check(
    z.refine(next => next.version === version + 1 && matches(next, body)),
  );
  const saved = await requestApi(
    signal =>
      client.PUT('/api/workspaces/{workspace}/orders/{number}', {
        signal,
        params: {
          path,
          header: {
            Origin: location.origin,
            'X-Principal': principal,
            'X-CSRF': '1',
            'If-Match': `"${version}"`,
          },
        },
        body,
      }),
    confirmation.parse,
    {
      timeoutMs: 10000,
      problem: (status, data) => editProblem(status, data, body),
    },
  ).catch((error: unknown) => {
    const reason = orderFailure(error);
    if (authorized() && (reason === 'unauthenticated' || reason === 'forbidden')) {
      onLoss(reason === 'unauthenticated' ? 'expired' : 'denied');
    }
    throw error;
  });
  if (authorized()) {
    cache.setQueryData(detail.queryKey, current =>
      current && current.version < saved.version ? saved : current,
    );
    void cache.invalidateQueries({ queryKey: scope });
  }
}
