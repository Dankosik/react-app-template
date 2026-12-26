import { expect, test } from 'vitest';
import { Conflict, type Edit, EditProblem, editProblem } from '../src/product/edit-order';
import { accessLoss, orderFailure, problem } from '../src/product/orders';
import { visitProblem } from '../src/product/visit-api';

const draft: Edit = {
  title: 'Review lamps',
  priority: 'normal',
  windows: [{ id: 'later', start: '07:30', end: '10:00' }],
};
const edit = (status: number, body: unknown) => editProblem(status, body, draft);
const fault = (status: number, code: string) => ({ status, code, title: 'private', detail: 'private' });

test('only recognized access problems withdraw a session, with expiry first across concurrent reads', () => {
  for (const decode of [problem, edit, visitProblem]) {
    const expired = orderFailure(decode(401, fault(401, 'unauthenticated')));
    const denied = orderFailure(decode(403, fault(403, 'forbidden')));
    expect(accessLoss(denied)).toBe('denied');
    expect(accessLoss(denied, expired)).toBe('expired');
    expect(accessLoss(expired, denied)).toBe('expired');
    expect(accessLoss(orderFailure(decode(503, fault(503, 'service_unavailable'))))).toBeUndefined();
    expect(decode(401, fault(401, 'forbidden'))).toBeUndefined();
    expect(decode(403, fault(401, 'forbidden'))).toBeUndefined();
    expect(decode(403, { status: 403, code: 'forbidden' })).toBeUndefined();
  }
});

test('a validation rejection keeps every issue, naming only submitted rows and using product copy', () => {
  const validation = fault(422, 'validation');
  const issues = [
    { field: 'start', row: 'later', message: 'private' },
    { field: 'end', row: 'absent', message: 'private' },
    { field: 'zone', message: 'private' },
  ];
  const error = edit(422, { ...validation, issues });
  expect(error).toBeInstanceOf(EditProblem);
  const summary = { message: 'The service rejected another field. Check the order details.' };
  expect(error).toMatchObject({
    issues: [{ control: 'start/later', message: 'Start at or after 08:00.' }, summary, summary],
  });
  expect(JSON.stringify(error)).not.toContain('private');
  for (const invalid of [undefined, [], [{ field: 'title' }], [...issues, null]]) {
    expect(edit(422, { ...validation, issues: invalid })).toBeUndefined();
  }
  expect(edit(422, { ...fault(422, 'stale_version'), issues })).toBeUndefined();
});

test('edit conflicts and visit replay expiry belong only to their operation and status', () => {
  const conflict = fault(412, 'stale_version');
  const expired = fault(410, 'expired');
  expect(edit(412, conflict)).toBeInstanceOf(Conflict);
  expect(visitProblem(412, conflict)).toBeUndefined();
  expect(visitProblem(410, expired)).toMatchObject({ code: 'expired' });
  expect(accessLoss('expired')).toBeUndefined();
  expect(edit(410, expired)).toBeUndefined();
  expect(visitProblem(409, fault(409, 'expired'))).toBeUndefined();
  expect(visitProblem(410, fault(410, 'in_progress'))).toBeUndefined();
  expect(visitProblem(409, fault(409, 'in_progress'))).toMatchObject({ code: 'in_progress' });
  expect(edit(400, fault(400, 'invalid_request'))).toBeInstanceOf(EditProblem);
  expect(visitProblem(400, fault(400, 'invalid_request'))).toMatchObject({ code: 'invalid_request' });
});
