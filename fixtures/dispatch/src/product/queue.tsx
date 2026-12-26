import { useQuery } from '@tanstack/react-query';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { z } from 'zod';
import { useLocale } from './locale';
import { type OrderQuery, orderFailure } from './orders';
import { QueueList } from './queue-rows';
import { queueViews } from './queue-views';
import { queueQuery } from './reads';
import type { Principal } from './session';
import type { OrderActions } from './work-order';
import './queue.css';

export const queueSearch = z.object({
  page: z.int().positive().optional().catch(undefined),
  prefix: z.int().positive().max(999999999).optional().catch(undefined),
  priority: z.enum(['normal', 'urgent']).optional().catch(undefined),
  sort: z.enum(['asc', 'desc']).optional().catch(undefined),
  size: z.literal(500).optional().catch(undefined),
  view: z
    .string()
    .refine(id => queueViews.some(view => view.id === id))
    .optional()
    .catch(undefined),
});
type Search = z.infer<typeof queueSearch>;

function selectedView(search: Search) {
  return queueViews.find(view => view.id === search.view);
}

export function queueRequest(search: Search): OrderQuery {
  const { page = 1, prefix, priority, sort } = search;
  return {
    page,
    size: selectedView(search)?.size ?? search.size ?? 25,
    ...(prefix && { prefix: String(prefix) }),
    ...(priority && { priority }),
    ...(sort && { sort }),
  };
}

type Props = {
  workspace: string;
  principal: Principal;
  query: OrderQuery;
  onLoss: OrderActions['onLoss'];
};

const from = '/protected/workspaces/$workspace/orders';

export function Queue({ principal, workspace, query, onLoss }: Props) {
  const { t, locale, matches } = useLocale();
  const search = useSearch({ from });
  const navigate = useNavigate({ from: '/workspaces/$workspace/orders' });
  const router = useRouter();
  const view = selectedView(search);
  const Rows = view?.Rows ?? QueueList;
  const { page = 1, size = 25, priority, prefix, sort } = query;
  const result = useQuery(queueQuery(principal, workspace, query));
  const { data } = result;
  const reason = orderFailure(result.error);
  const withdraw = useEffectEvent(onLoss);
  useEffect(() => {
    if (reason === 'unauthenticated' || reason === 'forbidden')
      withdraw(reason === 'forbidden' ? 'denied' : 'expired');
  }, [reason]);
  const [draft, setDraft] = useState(prefix ?? '');
  const [applied, setApplied] = useState(prefix);
  if (applied !== prefix) {
    setApplied(prefix);
    setDraft(prefix ?? '');
  }

  const [returnTarget] = useState(() => {
    const saved = router.options.context.returnFocus.current;
    return saved?.principal === principal && saved.href === router.state.location.href ? saved : undefined;
  });
  const restore = returnTarget?.href === router.state.location.href ? returnTarget.number : undefined;
  const pendingFocus = useRef<string | undefined>(restore && `order-${restore}`);
  const count = data && `${data.total.toLocaleString(locale)} ${matches(data.total)}`;
  const pages = data && Math.max(1, Math.ceil(data.total / size));
  const outOfRange = pages !== undefined && page > pages;
  useEffect(() => {
    if (!restore) delete router.options.context.returnFocus.current;
    if (result.isFetching || !pendingFocus.current) return;
    const target = pendingFocus.current;
    pendingFocus.current = undefined;
    if (document.activeElement !== document.body) return;
    if (!data) document.getElementById('queue-refresh')?.focus();
    else if (outOfRange) document.getElementById('last-page')?.focus();
    else if (
      !data.total ||
      (target.startsWith('order-') && !data.items.some(item => item.number === restore))
    )
      document.getElementById('queue-results')?.focus();
    else document.getElementById(target)?.focus();
  }, [router, data, outOfRange, restore, result.isFetching]);

  if (reason === 'unauthenticated' || reason === 'forbidden') return null;

  function change(update: Search, replace = false) {
    if (update.page) pendingFocus.current = 'queue-results';
    void navigate({
      search: previous => ({ ...previous, page: undefined, ...update }),
      hash: true,
      replace,
      resetScroll: false,
    });
  }

  return (
    <>
      <h1>{t('Pending orders')}</h1>
      <form
        className="queue-filters"
        onSubmit={event => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('priority');
          change({
            prefix: draft ? Number(draft) : undefined,
            priority: value === 'normal' || value === 'urgent' ? value : undefined,
          });
        }}
      >
        <label>
          {t('Order number prefix')}
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            pattern="[1-9][0-9]{0,8}"
            title={t('Enter up to nine digits, starting with 1–9.')}
            value={draft}
            onChange={event => setDraft(event.target.value)}
          />
        </label>
        <label>
          {t('Priority')}
          <select key={priority} name="priority" defaultValue={priority ?? ''}>
            <option value="">{t('All priorities')}</option>
            <option value="normal">{t('Normal')}</option>
            <option value="urgent">{t('Urgent')}</option>
          </select>
        </label>
        <button type="submit">{t('Apply filters')}</button>
      </form>
      <div className="actions queue-options">
        <label>
          {t('Order by')}
          <select
            value={sort ?? ''}
            onChange={event => {
              const value = event.target.value;
              change({ sort: value === 'asc' || value === 'desc' ? value : undefined });
            }}
          >
            <option value="">{t('Order number')}</option>
            <option value="desc">{t('Urgent first')}</option>
            <option value="asc">{t('Normal first')}</option>
          </select>
        </label>
        {queueViews.length > 0 && (
          <label>
            {t('View')}
            <select
              value={view?.id ?? ''}
              onChange={event => change({ view: event.target.value || undefined, size: undefined })}
            >
              <option value="">{t('Paged list')}</option>
              {queueViews.map(option => (
                <option key={option.id} value={option.id}>
                  {t(option.label)}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          id="queue-refresh"
          type="button"
          disabled={result.isFetching}
          onClick={() => {
            pendingFocus.current = data ? 'queue-refresh' : 'queue-results';
            void result.refetch();
          }}
        >
          {t(result.isError ? 'Try again' : 'Refresh')}
        </button>
      </div>
      {result.isError && (
        <p role="alert">{t(data ? 'Couldn’t refresh the queue.' : 'Couldn’t load the queue.')}</p>
      )}
      <p id="queue-results" tabIndex={-1} role="status">
        {data
          ? !data.available
            ? t('No orders in this workspace.')
            : !data.total
              ? t('No matching orders.')
              : outOfRange
                ? `${t('Page')} ${page} ${t('is no longer available.')} ${count}.`
                : `${count} · ${t('Page')} ${page} ${t('of')} ${pages}`
          : result.isFetching
            ? t('Loading queue…')
            : null}
      </p>
      {outOfRange && (
        <button type="button" id="last-page" onClick={() => change({ page: pages }, true)}>
          {t('Go to page')} {pages}
        </button>
      )}
      {data && data.total > 0 && !outOfRange && (
        <>
          <nav aria-label={t('Queue pages')}>
            <button type="button" disabled={page === 1} onClick={() => change({ page: page - 1 })}>
              {t('Previous page')}
            </button>
            <button type="button" disabled={page === pages} onClick={() => change({ page: page + 1 })}>
              {t('Next page')}
            </button>
          </nav>
          <Rows
            key={JSON.stringify([query, view?.id])}
            items={data.items}
            sort={sort}
            restore={restore}
            onSort={sort => {
              pendingFocus.current = document.activeElement?.id || 'queue-results';
              change({ sort });
            }}
          />
        </>
      )}
    </>
  );
}
