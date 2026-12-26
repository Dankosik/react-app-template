import { useCallback, useRef, useState } from 'react';
import { useLocale } from './locale';
import { OrderLink, type QueueRows } from './queue-rows';
import './queue-table.css';

const sorting = {
  none: { aria: 'none', icon: '↕', next: 'asc' },
  asc: { aria: 'ascending', icon: '↑', next: 'desc' },
  desc: { aria: 'descending', icon: '↓', next: undefined },
} as const;

export function QueueTable({ items, sort, onSort }: QueueRows) {
  const { t, locale } = useLocale();
  const priority = sorting[sort ?? 'none'];
  const [selected, setSelected] = useState<string[]>([]);
  const sortButton = useRef<HTMLButtonElement>(null);
  const trackRow = useCallback((row: HTMLTableRowElement | null) => {
    return () => {
      if (row?.contains(document.activeElement)) sortButton.current?.focus();
    };
  }, []);
  // A refresh can change this page without changing its URL. Forget departed orders permanently.
  const review = items.filter(order => selected.includes(order.number));
  if (review.length !== selected.length) setSelected(review.map(order => order.number));

  return (
    <div className="queue-table">
      <output>
        {review.length.toLocaleString(locale)} {t('selected on this page')}
      </output>
      <details>
        <summary>{t('Review selected orders')}</summary>
        {review.length ? (
          <ul aria-label={t('Selected orders')}>
            {review.map(order => (
              <li key={order.number}>
                {order.workspace} / {order.number}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('Use the checkboxes to select orders on this page.')}</p>
        )}
      </details>
      <table>
        <caption>{t('Work orders')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('Order')}</th>
            <th scope="col" aria-sort={priority.aria}>
              <button
                type="button"
                ref={sortButton}
                id="sort-priority"
                aria-label={t('Sort by priority')}
                onClick={() => onSort(priority.next)}
              >
                {t('Priority')} <span aria-hidden="true">{priority.icon}</span>
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map(order => (
            <tr key={order.number} ref={trackRow}>
              <th scope="row">
                <input
                  type="checkbox"
                  aria-label={`${t('Select order')} ${order.number}`}
                  checked={selected.includes(order.number)}
                  onChange={event => {
                    setSelected(
                      event.currentTarget.checked
                        ? [...selected, order.number]
                        : selected.filter(number => number !== order.number),
                    );
                  }}
                />
                <OrderLink order={order} />
                <div>{order.title}</div>
              </th>
              <td>{t(order.priority)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
