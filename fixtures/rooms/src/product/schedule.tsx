import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { reserve, SessionLost, schedule } from './bookings';
import { type Day, type Proposal, sameSlot } from './contract';

type Props = { day: Day; member: string; check: () => void };
type Attempt = ReturnType<typeof reserve>;

export function Schedule({ day, member, check }: Props) {
  const client = useQueryClient();
  const options = schedule(member, day);
  const query = useQuery(options);
  const [selection, select] = useState<Proposal | null>(null);
  const [recovery, setRecovery] = useState<Attempt>();
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  const message = useRef<HTMLParagraphElement>(null);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (notice) message.current?.focus();
  }, [notice]);

  if (query.error instanceof SessionLost)
    return (
      <section>
        <p role="alert">Your membership changed. Sign in again to check your reservation.</p>
        <button type="button" onClick={check}>
          Check membership
        </button>
      </section>
    );
  if (!query.data)
    return query.isError ? (
      <>
        <p role="alert">Couldn’t load availability.</p>
        <button type="button" onClick={() => void query.refetch()}>
          Try again
        </button>
      </>
    ) : (
      <p role="status">Loading availability…</p>
    );

  const { rooms, mine } = query.data;
  const revision = mine?.revision ?? 0;
  const canBook =
    !query.isError &&
    !query.isFetching &&
    selection &&
    revision === selection.revision &&
    rooms
      .find(row => row.name === selection.room)
      ?.times.some(slot => slot.time === selection.time && slot.available);

  async function send(attempt: Attempt) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setNotice('');
    const outcome = await attempt(controller.signal);
    if (outcome.kind === 'accepted') void client.invalidateQueries({ queryKey: options.queryKey });
    if (controller.signal.aborted) return;
    active.current = null;
    setPending(false);
    if (outcome.kind === 'unknown') {
      setRecovery(() => attempt);
      setNotice(
        'Outcome unknown. Recover the same request within five minutes or reload to check your booking.',
      );
    } else if (outcome.kind === 'accepted') {
      setRecovery(undefined);
      select(null);
      // Another tab can reschedule between acceptance and replay. Only the read owns the current slot.
      setNotice(recovery ? 'Original request confirmed.' : 'Reservation confirmed.');
    } else if (outcome.kind === 'blocked') {
      if (outcome.reason === 'session') return check();
      setRecovery(undefined);
      setNotice(
        outcome.reason === 'taken'
          ? 'Another member took this slot. Choose another time.'
          : 'Your reservation changed. Check the latest booking and select again.',
      );
      void query.refetch();
    } else {
      setRecovery(undefined);
      select(null);
      setNotice('Recovery expired. Check your current booking before making another request.');
      void query.refetch();
    }
  }

  return (
    <>
      <div className="summary">
        <strong>
          {recovery
            ? 'Booking unconfirmed'
            : query.isFetching
              ? 'Checking latest schedule…'
              : query.isError
                ? 'Refresh to check your current booking'
                : mine
                  ? `Your booking · ${mine.room} at ${mine.time} UTC`
                  : 'No booking for this day'}
        </strong>
        <button
          type="button"
          className="text"
          disabled={pending || query.isFetching}
          onClick={() => void query.refetch()}
        >
          Refresh
        </button>
      </div>
      {query.isError && (
        <p role="alert">
          Couldn’t refresh availability. Showing the last known schedule. Use Refresh to try again.
        </p>
      )}
      <form
        onSubmit={event => {
          event.preventDefault();
          if (recovery) void send(recovery);
          else if (selection && canBook) void send(reserve(member, selection));
        }}
      >
        <table>
          <caption>
            {day.building} · {day.date} · One hour per member · UTC
          </caption>
          <thead>
            <tr>
              <th scope="col">Room</th>
              <th scope="col">Start time</th>
            </tr>
          </thead>
          <tbody>
            {rooms.map(room => (
              <tr key={room.name}>
                <th scope="row">
                  {room.name}
                  <small>{room.seats} seats</small>
                </th>
                <td>
                  <div className="times">
                    {room.times.map(({ time, available }) => {
                      const slot = { room: room.name, time };
                      return (
                        <label key={time} className={available ? undefined : 'unavailable'}>
                          <input
                            type="radio"
                            name="start"
                            checked={sameSlot(selection, slot)}
                            disabled={!available || pending || !!recovery || query.isError}
                            aria-label={`${room.name} at ${time}${available ? '' : ' unavailable'}`}
                            onChange={() => {
                              setNotice('');
                              select({ ...day, ...slot, revision });
                            }}
                          />
                          {time}
                        </label>
                      );
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rooms.some(room => room.times.some(slot => slot.available)) && (
          <p>No times left here. Try another building or day.</p>
        )}
        <p tabIndex={-1} ref={message} role="status">
          {pending ? 'Checking your request…' : notice}
        </p>
        {selection && (
          <>
            <p>
              Selected · {selection.room} at {selection.time} UTC
            </p>
            <div className="actions">
              <button type="submit" disabled={pending || (!recovery && !canBook)}>
                {recovery ? 'Recover request' : mine ? 'Reschedule' : 'Reserve'}
              </button>
              {!recovery && (
                <button
                  type="button"
                  className="text"
                  disabled={pending}
                  onClick={() => {
                    select(null);
                    setNotice('Selection cleared.');
                  }}
                >
                  Discard
                </button>
              )}
            </div>
          </>
        )}
      </form>
    </>
  );
}
