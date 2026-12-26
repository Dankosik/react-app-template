import { queryOptions } from '@tanstack/react-query';
import * as z from 'zod/mini';
import { requestWithSession } from '../platform/browser-session';
import { createIntent, type Outcome } from '../platform/intent';
import { requestApi } from '../platform/request-api';
import {
  availability,
  type Day,
  membership,
  type Proposal,
  type Reservation,
  reservation,
  sameSlot,
} from './contract';

const timeoutMs = 8000;
const csrf = { 'X-Rooms': '1' };
export const session = queryOptions({
  queryKey: ['membership'],
  staleTime: Infinity,
  retryOnMount: false,
  queryFn: ({ signal }) =>
    requestWithSession('/api/membership', { method: 'GET', signal, timeoutMs }, (status, body) => {
      if (status !== 200) throw new Error();
      return membership.parse(body);
    }),
});

export function changeMembership(name: string | null) {
  return requestWithSession(
    '/api/membership',
    {
      method: 'POST',
      timeoutMs,
      headers: { ...csrf, 'X-Member': name ?? '' },
    },
    status => {
      if (status !== 204) throw new Error();
    },
  );
}

export class SessionLost extends Error {}

export function schedule(member: string, day: Day) {
  return queryOptions({
    queryKey: ['availability', member, day],
    refetchOnWindowFocus: false,
    retryOnMount: false,
    queryFn: async ({ signal }) => {
      const result = await requestWithSession(
        `/api/availability?${new URLSearchParams(day)}`,
        {
          method: 'GET',
          timeoutMs,
          signal,
          headers: { 'X-Member': member },
        },
        (status, body) => {
          if (status === 401) return null;
          if (status !== 200) throw new Error();
          return availability.parse(body);
        },
      );
      if (!result) throw new SessionLost();
      const { mine } = result;
      if (
        result.building !== day.building ||
        result.date !== day.date ||
        (mine && (mine.member !== member || mine.building !== day.building || mine.date !== day.date))
      )
        throw new Error('Unexpected schedule');
      return result;
    },
  });
}

type Reason = 'taken' | 'changed' | 'session';
class Refusal extends Error {
  constructor(readonly reason: Reason) {
    super(reason);
  }
}

async function submit(
  { member, proposal }: { member: string; proposal: Proposal },
  key: string,
  signal: AbortSignal,
): Promise<Outcome<Reservation, Reason>> {
  try {
    const receipt = await requestApi<Reservation>(
      async signal => {
        const response = await fetch('/api/reservations', {
          method: 'POST',
          mode: 'same-origin',
          redirect: 'error',
          signal,
          headers: {
            ...csrf,
            'X-Member': member,
            'Content-Type': 'application/json',
            'Idempotency-Key': key,
          },
          body: JSON.stringify(proposal),
        });
        const body = await response.json();
        return response.ok ? { response, data: body } : { response, error: body };
      },
      body => {
        const saved = reservation.parse(body);
        if (
          saved.member !== member ||
          saved.building !== proposal.building ||
          saved.date !== proposal.date ||
          !sameSlot(saved, proposal) ||
          saved.revision !== proposal.revision + 1
        )
          throw new Error();
        return saved;
      },
      {
        signal,
        timeoutMs,
        problem: (status, body) => {
          const result = z.object({ code: z.enum(['taken', 'changed', 'session']) }).safeParse(body);
          if (!result.success) return;
          const { code } = result.data;
          if (status === (code === 'session' ? 401 : 409)) return new Refusal(code);
          return undefined;
        },
      },
    );
    return { kind: 'accepted', receipt };
  } catch (error) {
    if (error instanceof Refusal) return { kind: 'blocked', reason: error.reason };
    return { kind: 'unknown' };
  }
}

export function reserve(member: string, proposal: Proposal) {
  return createIntent({ member, proposal }, submit, 5 * 60 * 1000);
}
