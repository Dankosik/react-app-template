import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { components } from '../../src/product/dispatch';

type Order = components['schemas']['Order'];
type FieldIssue = components['schemas']['FieldIssue'];
type VisitStatus = components['schemas']['VisitStatus'];
type VisitIntent = Pick<Order, 'workspace' | 'number'> & {
  principal: components['schemas']['Principal'];
  key: string;
  note: string;
};
type Visit = VisitIntent & VisitStatus;

const minute = z.iso.time({ precision: -1 });
export const editBody = z.strictObject({
  title: z.string(),
  priority: z.enum(['normal', 'urgent']),
  windows: z.array(z.strictObject({ id: z.string().min(1), start: minute, end: minute })),
});

export function validateEdit({ title, windows }: components['schemas']['EditOrder']) {
  const issues: FieldIssue[] = [];
  if (!title.trim()) issues.push({ field: 'title', message: 'Enter a title.' });
  if (new Set(windows.map(row => row.id)).size !== windows.length) {
    issues.push({ field: 'windows', message: 'Each contact window needs a unique identifier.' });
  }
  for (const { id, start, end } of windows) {
    if (start < '08:00') {
      issues.push({ field: 'start', row: id, message: 'Contact windows must start at or after 08:00.' });
    }
    if (end <= start) {
      issues.push({ field: 'end', row: id, message: 'End must be after start.' });
    }
  }
  return issues;
}

export const visitBody = z.strictObject({ note: z.string() });
type Attempt = VisitIntent & { expires: number; inProgress: boolean; receipt?: string };

export function visitRecords() {
  // Keep expired keys for the whole scenario. Even a very late replay cannot start a second visit.
  const attempts = new Map<string, Attempt>();
  const visits: Visit[] = [];
  const visitKeys: string[] = [];
  let now = 0;
  let enabled = true;

  function begin(intent: VisitIntent) {
    const { principal, workspace, number, key, note } = intent;
    visitKeys.push(key);
    if (!enabled) return 'unsupported';
    const attempt = attempts.get(key);
    if (!attempt) {
      const first: Attempt = { ...intent, inProgress: false, expires: now + 300_000 };
      attempts.set(key, first);
      return first;
    }
    if (
      attempt.principal !== principal ||
      attempt.workspace !== workspace ||
      attempt.number !== number ||
      attempt.note !== note
    )
      return 'mismatch';
    if (now >= attempt.expires) return 'expired';
    if (attempt.inProgress) return 'in_progress';
    return attempt;
  }

  function accept(attempt: Attempt) {
    // One synchronous step records both effect and replay result, before HTTP delivery.
    const { principal, workspace, number, key, note } = attempt;
    const receipt = randomUUID();
    visits.push({ principal, workspace, number, key, note, receipt, state: 'pending' });
    attempt.receipt = receipt;
    return receipt;
  }

  return {
    begin,
    accept,
    controls: {
      visits,
      visitKeys,
      advance(ms: number) {
        if (!Number.isFinite(ms) || ms < 0) throw new Error('Invalid clock advance');
        now += ms;
      },
      disableReplay() {
        enabled = false;
      },
      settle(receipt: string, state: Exclude<VisitStatus['state'], 'pending'>) {
        const visit = visits.find(visit => visit.receipt === receipt);
        if (visit?.state !== 'pending') throw new Error('Expected a pending visit');
        visit.state = state;
      },
    },
  };
}
