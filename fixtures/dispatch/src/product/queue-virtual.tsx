import { defaultRangeExtractor, type Range, useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useLocale } from './locale';
import { OrderLink, type QueueRows } from './queue-rows';
import './queue-virtual.css';

export function QueueVirtual({ items, restore }: QueueRows) {
  const { t } = useLocale();
  const viewport = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(restore);
  const current = items.findIndex(order => order.number === active);
  const orderAt = useCallback(
    (index: number) => {
      const order = items[index];
      if (!order) throw new RangeError('Row outside the current page');
      return order;
    },
    [items],
  );
  const rangeExtractor = useCallback(
    (range: Range) => {
      const visible = defaultRangeExtractor(range);
      if (current < 0) return visible;
      // Keep native Tab and Shift+Tab adjacent even after scrolling far away from focus.
      const neighbors = defaultRangeExtractor({
        ...range,
        startIndex: current,
        endIndex: current,
        overscan: 1,
      });
      return [...new Set([...visible, ...neighbors])].sort((a, b) => a - b);
    },
    [current],
  );
  const list = useVirtualizer({
    count: items.length,
    getScrollElement: () => viewport.current,
    getItemKey: useCallback((index: number) => orderAt(index).number, [orderAt]),
    estimateSize: () => 134,
    rangeExtractor,
  });
  const rows = list.getVirtualItems();
  const target = rows.find(row => row.key === active)?.key;
  useLayoutEffect(() => {
    if (!target) return;
    if (document.activeElement !== document.body && !viewport.current?.contains(document.activeElement))
      return;
    document.getElementById(`order-${target}`)?.focus();
  }, [target]);
  // Reveal the link after the virtualizer measures the newly wrapped rows.
  useLayoutEffect(() => {
    const pane = viewport.current;
    if (!pane) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      const link = document.activeElement;
      if (!link || !pane.contains(link)) return;
      frame = requestAnimationFrame(() => {
        if (link === document.activeElement) link.scrollIntoView({ block: 'center' });
      });
    });
    observer.observe(pane);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <p>
        {t(
          'Tab through orders. On an order link, use Home or End to jump to the first or last on this page.',
        )}
      </p>
      <div className="queue-virtual" ref={viewport}>
        <ol
          className="queue-list"
          aria-label={t('Orders on this page')}
          style={{ height: list.getTotalSize() }}
          onKeyDown={event => {
            if (event.key !== 'Home' && event.key !== 'End') return;
            event.preventDefault();
            const number = event.key === 'Home' ? items[0]?.number : items.at(-1)?.number;
            if (number === active) document.activeElement?.scrollIntoView({ block: 'center' });
            else setActive(number);
          }}
          onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setActive(undefined);
          }}
        >
          {rows.map(row => {
            const order = orderAt(row.index);
            return (
              <li
                key={row.key}
                data-index={row.index}
                aria-posinset={row.index + 1}
                aria-setsize={items.length}
                ref={list.measureElement}
                style={{ top: row.start }}
                onFocus={() => setActive(order.number)}
              >
                <OrderLink order={order} /> · {t(order.priority)}
                <div>{order.title}</div>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}
