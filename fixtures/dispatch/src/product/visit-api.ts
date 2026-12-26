import * as z from 'zod/mini';
import { createIntent, type Outcome } from '../platform/intent';
import { requestApi } from '../platform/request-api';
import type { operations } from './dispatch';
import { client, orderFailure, problem, problemBody } from './orders';
import type { Address } from './reads';
import type { Principal } from './session';

type Visit = Address & { principal: Principal; note: string };
type Responses = operations['requestVisit']['responses'];
type Code = Responses[400 | 409 | 410]['content']['application/problem+json']['code'];

class VisitProblem extends Error {
  constructor(readonly code: Code) {
    super(code);
  }
}

function visitProblem(status: number, body: unknown) {
  const parsed = problemBody.safeParse(body);
  if (!parsed.success || parsed.data.status !== status) return;
  const { code } = parsed.data;
  if (
    (status === 400 && code === 'invalid_request') ||
    (status === 409 && (code === 'mismatch' || code === 'in_progress' || code === 'unsupported')) ||
    (status === 410 && code === 'expired')
  )
    return new VisitProblem(code);
  return problem(status, body);
}

const receipt = z.object({ receipt: z.uuid() });

async function sendVisit(
  { principal, note, workspace, number }: Visit,
  key: string,
  signal: AbortSignal,
): Promise<Outcome<string, Code | 'unauthenticated' | 'forbidden'>> {
  try {
    const accepted = await requestApi(
      signal =>
        client.POST('/api/workspaces/{workspace}/orders/{number}/visits', {
          signal,
          params: {
            path: { workspace, number },
            header: {
              Origin: location.origin,
              'X-Principal': principal,
              'X-CSRF': '1',
              'Idempotency-Key': key,
            },
          },
          body: { note },
        }),
      receipt.parse,
      { signal, timeoutMs: 10000, successStatus: 202, problem: visitProblem },
    );
    return { kind: 'accepted', receipt: accepted.receipt };
  } catch (error) {
    if (error instanceof VisitProblem) {
      return { kind: error.code === 'in_progress' ? 'unknown' : 'blocked', reason: error.code };
    }
    const reason = orderFailure(error);
    if (reason === 'unauthenticated' || reason === 'forbidden') return { kind: 'unknown', reason };
    return { kind: 'unknown' };
  }
}

export function visitIntent(input: Visit) {
  return createIntent(input, sendVisit, 5 * 60 * 1000);
}

export async function readVisit(
  path: operations['getVisit']['parameters']['path'],
  principal: Principal,
  signal: AbortSignal,
) {
  let retryAfter: string | null = null;
  const status = await requestApi(
    async signal => {
      const reply = await client.GET('/api/workspaces/{workspace}/orders/{number}/visits/{receipt}', {
        signal,
        params: { path, header: { 'X-Principal': principal } },
      });
      retryAfter = reply.response.headers.get('Retry-After');
      return reply;
    },
    z.object({ receipt: z.literal(path.receipt), state: z.enum(['pending', 'scheduled', 'declined']) }).parse,
    { signal, timeoutMs: 10000, problem },
  );
  if (status.state !== 'pending') return { state: status.state };
  if (!retryAfter || !/^\d+$/.test(retryAfter)) throw new Error('Missing scheduling delay');
  return { state: status.state, retryAtMs: Date.now() + Math.max(1, Number(retryAfter)) * 1000 };
}
