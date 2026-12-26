import { type QueryKey, useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useState } from 'react';
import * as z from 'zod/mini';
import { subscribe } from '../platform/event-stream';
import { useLocale } from './locale';
import { orderQueries, queueQuery, type Target } from './reads';
import type { Principal } from './session';

type Props = {
  principal: Principal;
  params: Target;
  onDisconnect?: () => void;
};

const notices = {
  idle: '',
  connecting: 'Connecting to order updates…',
  open: 'Watching for order changes.',
  retrying: 'Orders may be out of date. Reconnecting…',
  stopped: 'Order updates stopped. Orders may be out of date.',
};
const sequenceNumber = z.pipe(z.string().check(z.regex(/^[1-9]\d*$/)), z.transform(Number));
const sequence = z.pipe(sequenceNumber, z.int());

export function OrderStream({ principal, params, onDisconnect }: Props) {
  const { t } = useLocale();
  const client = useQueryClient();
  const { workspace } = params;
  const [state, setState] = useState<keyof typeof notices>('idle');
  const watching = state !== 'idle' && state !== 'stopped';
  const disconnected = useEffectEvent(() => onDisconnect?.());
  const refresh = useEffectEvent(() => {
    function read(queryKey: QueryKey) {
      const filter = { queryKey, exact: true, type: 'active' as const };
      // An initial read without cached data could otherwise be reused across a change.
      void client.cancelQueries(filter);
      void client.invalidateQueries(filter);
    }
    if ('query' in params) read(queueQuery(principal, workspace, params.query).queryKey);
    else {
      const { detail, collection } = orderQueries(principal, params);
      read(detail.queryKey);
      read(collection.queryKey);
    }
  });
  useEffect(() => {
    if (!watching) return;
    let last = 0;
    return subscribe(`/api/workspaces/${workspace}/events`, {
      event: 'orders-changed',
      timeoutMs: 10000,
      maxReconnects: 1,
      onOpen() {
        last = 0;
        setState('open');
        refresh();
      },
      onMessage(data) {
        const next = sequence.safeParse(data);
        if (next.success) {
          if (next.data <= last) return;
          last = next.data;
        }
        refresh();
      },
      onError({ retrying, wasOpen }) {
        setState(retrying ? 'retrying' : 'stopped');
        if (wasOpen) disconnected();
        // EventSource hides HTTP status. Existing reads handle access loss.
        if (!retrying) refresh();
      },
    });
  }, [watching, workspace]);

  return (
    <div className="actions">
      <button type="button" onClick={() => setState(watching ? 'idle' : 'connecting')}>
        {t(watching ? 'Stop watching' : state === 'stopped' ? 'Reconnect' : 'Watch orders')}
      </button>
      {state !== 'idle' && <span role="status">{t(notices[state])}</span>}
    </div>
  );
}
