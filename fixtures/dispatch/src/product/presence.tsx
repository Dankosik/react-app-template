import { useEffect, useEffectEvent, useState } from 'react';
import * as z from 'zod/mini';
import { watchPresence } from '../platform/presence';
import { useLocale } from './locale';
import type { Principal } from './session';
import type { OrderActions } from './work-order';

type View = 'idle' | 'joining' | 'reconnecting' | 'unavailable' | Principal[];
const labels = { alex: 'Alex', blair: 'Blair' };

export function Presence({ order: { workspace, number }, principal, onLoss }: OrderActions) {
  const { t } = useLocale();
  const [view, setView] = useState<View>('idle');
  const active = view !== 'idle' && view !== 'unavailable';
  const withdraw = useEffectEvent(onLoss);
  useEffect(() => {
    if (!active) return;
    const snapshot = z.strictObject({
      workspace: z.literal(workspace),
      number: z.literal(number),
      viewers: z
        .array(z.enum(['alex', 'blair']))
        .check(z.refine(people => people.includes(principal) && new Set(people).size === people.length)),
    });
    return watchPresence({
      url: '/api/presence',
      join: JSON.stringify({ workspace, number, principal }),
      renewMs: 1000,
      timeoutMs: 5000,
      receive(value) {
        const result = snapshot.safeParse(value);
        if (!result.success) return false;
        setView(result.data.viewers);
        return true;
      },
      retryDelay(code, attempt) {
        if (code === 4401 || code === 4403) {
          withdraw(code === 4401 ? 'expired' : 'denied');
          return;
        }
        const delay = [750, 1500][attempt];
        setView(delay === undefined ? 'unavailable' : 'reconnecting');
        return delay;
      },
    });
  }, [active, principal, workspace, number]);

  return (
    <div>
      <button type="button" onClick={() => setView(active ? 'idle' : 'joining')}>
        {t(active ? 'Leave room' : 'Join room')}
      </button>
      <p role="status">
        {Array.isArray(view)
          ? `${t('Viewing now')} · ${view.map(person => labels[person]).join(', ')}`
          : t(
              view === 'joining'
                ? 'Joining room…'
                : view === 'reconnecting'
                  ? 'Reconnecting to room…'
                  : view === 'unavailable'
                    ? 'Presence unavailable. Join the room to try again.'
                    : 'Join to see other viewers and share your name.',
            )}
      </p>
    </div>
  );
}
