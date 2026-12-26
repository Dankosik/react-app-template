import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useEffectEvent } from 'react';
import { integrations } from './integrations';
import { useLocale } from './locale';
import { type Order, orderFailure } from './orders';
import { type Address, orderQueries } from './reads';
import type { Principal } from './session';

export type OrderActions = {
  order: Order;
  principal: Principal;
  onLoss: (reason: 'expired' | 'denied') => void;
};

type Props = {
  principal: Principal;
  params: Address;
  note: string;
  onEdit: (text: string) => void;
  onLoss: OrderActions['onLoss'];
  actions: (props: OrderActions, hasNote: boolean) => ReactNode;
};

export function WorkOrder({ principal, params, note, onEdit, onLoss, actions }: Props) {
  const { t, locale } = useLocale();
  const queries = orderQueries(principal, params);
  const order = useQuery(queries.detail);
  const list = useQuery(queries.collection);
  const failures = [order.error, list.error].filter(Boolean).map(orderFailure);
  const loss = failures.includes('unauthenticated')
    ? 'expired'
    : failures.includes('forbidden')
      ? 'denied'
      : null;
  const withdraw = useEffectEvent(onLoss);
  useEffect(() => {
    if (loss) withdraw(loss);
  }, [loss]);
  if (loss) return null;

  function refresh() {
    void order.refetch();
    void list.refetch();
  }

  if (order.isPending)
    return (
      <p role="status">
        {t('Loading work order')} {params.number}…
      </p>
    );
  const missing = orderFailure(order.error) === 'not_found';
  return (
    <>
      {order.data && !missing && (
        <>
          <h1>{order.data.title}</h1>
          <p>
            {t('Location')} · {order.data.location}
          </p>
          <label htmlFor="draft">{t('Draft note')}</label>
          <textarea
            id="draft"
            autoComplete="off"
            value={note}
            onChange={event => onEdit(event.target.value)}
          />
          <small>
            {t('Only in this tab. Leaving this order, reloading or signing out clears the note.')}
          </small>
          {actions({ order: order.data, principal, onLoss }, !!note)}
          {integrations.tools?.({ order: order.data, principal, onLoss })}
        </>
      )}
      {list.data && (
        <p>
          {list.data.total === 0
            ? t('No orders in this workspace.')
            : `${t('Orders in workspace')} · ${list.data.total.toLocaleString(locale)}`}
        </p>
      )}
      {order.isError ? (
        <p role="alert">
          {t(
            missing
              ? 'Work order not found.'
              : order.data
                ? 'Couldn’t refresh the work order.'
                : 'Couldn’t load the work order.',
          )}
        </p>
      ) : list.isError ? (
        <p role="alert">{t('Couldn’t load the workspace count.')}</p>
      ) : null}
      <button type="button" disabled={order.isFetching || list.isFetching} onClick={refresh}>
        {t(failures.length ? 'Try again' : 'Refresh')}
      </button>
    </>
  );
}
