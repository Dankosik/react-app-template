import { Link, useRouter } from '@tanstack/react-router';
import type { ComponentType } from 'react';
import { useLocale } from './locale';
import type { Order, OrderQuery } from './orders';
import { sessionQuery } from './session';

export type QueueRows = {
  items: Order[];
  sort: OrderQuery['sort'];
  onSort: (sort: OrderQuery['sort']) => void;
  restore: string | undefined;
};

export type QueueView = {
  id: string;
  label: string;
  size: 25 | 500;
  Rows: ComponentType<QueueRows>;
};

export function OrderLink({ order: { workspace, number } }: { order: Order }) {
  const { t } = useLocale();
  const router = useRouter();
  return (
    <Link
      id={`order-${number}`}
      to="/workspaces/$workspace/orders/$number"
      params={{ workspace, number }}
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const { client, returnFocus } = router.options.context;
        const session = client.getQueryData(sessionQuery.queryKey);
        if (session)
          returnFocus.current = { href: router.state.location.href, number, principal: session.principal };
      }}
    >
      {t('Open order')} {number}
    </Link>
  );
}

export function QueueList({ items }: QueueRows) {
  const { t } = useLocale();
  return (
    <ol className="queue-list">
      {items.map(order => (
        <li key={order.number}>
          <OrderLink order={order} /> · {t(order.priority)}
          <div>{order.title}</div>
        </li>
      ))}
    </ol>
  );
}
