import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as z from 'zod/mini';
import { trackReceipt } from '../platform/track-receipt';
import { useLocale } from './locale';
import { orderFailure } from './orders';
import { orderQueries } from './reads';
import { readVisit, visitIntent } from './visit-api';
import type { OrderActions } from './work-order';
import './visits.css';

export type VisitState = {
  note: string;
  intent?: ReturnType<typeof visitIntent>;
  blocked?: string;
  accepted?: string;
};

type Props = OrderActions & {
  children?: (hasReference: boolean) => ReactNode;
  state: VisitState | undefined;
  setState: Dispatch<SetStateAction<VisitState | undefined>>;
};

function Receipt({ order, principal, onLoss, receipt }: OrderActions & { receipt: string }) {
  const { t } = useLocale();
  const { workspace, number } = order;
  const client = useQueryClient();
  const queryKey = useMemo(
    () => [...orderQueries(principal, { workspace, number }).detail.queryKey, 'visits', receipt],
    [principal, workspace, number, receipt],
  );
  // Subscribe to the scoped snapshot. Only the bounded watch can initiate reads.
  type Status = Awaited<ReturnType<typeof readVisit>>;
  const { data } = useQuery<Status>({ queryKey, queryFn: skipToken });
  const [watch, setWatch] = useState<'running' | 'paused' | 'failed' | 'done'>('running');
  const withdraw = useEffectEvent(onLoss);
  useEffect(() => {
    if (watch !== 'running') return;
    const controller = new AbortController();
    const { signal } = controller;
    const previous = client.getQueryData<Status>(queryKey);
    async function check(budget: AbortSignal) {
      // Discard a setup already cleaned up by StrictMode before starting a shared fetch.
      await Promise.resolve();
      budget.throwIfAborted();
      const current = await client.fetchQuery({
        queryKey,
        networkMode: 'always',
        queryFn: ({ signal }) =>
          readVisit({ workspace, number, receipt }, principal, AbortSignal.any([signal, budget])),
      });
      return current.retryAtMs === undefined ? { terminal: true as const } : { retryAtMs: current.retryAtMs };
    }
    void trackReceipt(check, { signal, timeoutMs: 10000, maxReads: 3, notBeforeMs: previous?.retryAtMs ?? 0 })
      .then(result => {
        if (!signal.aborted) setWatch(result === 'terminal' ? 'done' : 'paused');
      })
      .catch(error => {
        if (signal.aborted) return;
        const code = orderFailure(error);
        if (code === 'unauthenticated' || code === 'forbidden') {
          withdraw(code === 'unauthenticated' ? 'expired' : 'denied');
        } else setWatch('failed');
      });
    return () => controller.abort();
  }, [watch, client, principal, workspace, number, receipt, queryKey]);

  if (data?.state === 'scheduled') return <p role="status">{t('Visit scheduled.')}</p>;
  if (data?.state === 'declined') return <p role="status">{t('Visit declined.')}</p>;
  return (
    <>
      <p role="status">
        {data && t('Scheduling pending.')}{' '}
        {t(
          watch === 'running'
            ? 'Checking status…'
            : watch === 'failed'
              ? 'Couldn’t check status.'
              : 'Tracking paused.',
        )}
      </p>
      {watch === 'running' ? (
        <button type="button" onClick={() => setWatch('paused')}>
          {t('Stop tracking')}
        </button>
      ) : (
        <button type="button" onClick={() => setWatch('running')}>
          {t('Resume tracking')}
        </button>
      )}
    </>
  );
}

export function Visits({ order, principal, onLoss, state, setState, children }: Props) {
  const { t } = useLocale();
  const { workspace, number } = order;
  const prefix = `${principal}:${workspace}:${number}:`;
  const note = state?.note ?? '';
  const [reference, setReference] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [sending, setSending] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  async function submit() {
    if (current.current || state?.accepted || state?.blocked) return;
    const controller = new AbortController();
    current.current = controller;
    const intent = state?.intent ?? visitIntent({ principal, workspace, number, note });
    setState({ note, intent });
    setSending(true);
    const result = await intent(controller.signal);
    if (controller.signal.aborted) return;
    current.current = null;
    setSending(false);
    if (result.kind === 'accepted') {
      setState({ note, accepted: result.receipt });
      setSelected(result.receipt);
    } else if (result.kind === 'unknown') {
      if (result.reason === 'unauthenticated') onLoss('expired');
      if (result.reason === 'forbidden') onLoss('denied');
    } else {
      const reason = result.kind === 'blocked' ? result.reason : result.kind;
      const blocked =
        reason === 'expired'
          ? 'The replay window expired.'
          : reason === 'mismatch'
            ? 'The original request differs.'
            : reason === 'unsupported'
              ? 'Replay is unavailable.'
              : 'The service rejected this request.';
      setState({ note, blocked });
    }
  }

  const visits = (
    <section className="site-visits" aria-label={t('Site visits')}>
      <form
        onSubmit={event => {
          event.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="visit-note">{t('Site visit instructions (optional)')}</label>
        <input
          id="visit-note"
          autoComplete="off"
          value={note}
          readOnly={Boolean(state?.intent || state?.accepted || state?.blocked)}
          onChange={event => setState({ note: event.target.value })}
        />
        {state?.accepted ? (
          <>
            <p role="status">{t('Visit request accepted. Copy this reference before leaving.')}</p>
            <code>
              {prefix}
              {state.accepted}
            </code>
            <button type="button" onClick={() => setState({ note })}>
              {t('Prepare another visit')}
            </button>
          </>
        ) : state?.blocked ? (
          <p role="alert">
            {t(state.blocked)} {t('Outcome unresolved. Check with dispatch before requesting another visit.')}
          </p>
        ) : (
          <>
            {state?.intent && !sending && (
              <p role="alert">{t('Outcome unknown. Recover this request before leaving.')}</p>
            )}
            <button type="submit" disabled={sending}>
              {t(sending ? 'Sending…' : state?.intent ? 'Recover request' : 'Request visit')}
            </button>
            <small>
              {t(
                'Recovery uses the same request for five minutes in this tab. Leaving or reloading clears it.',
              )}
            </small>
          </>
        )}
      </form>

      <form
        onSubmit={event => {
          event.preventDefault();
          const parsed = z.uuid().safeParse(reference.slice(prefix.length));
          if (!reference.startsWith(prefix) || !parsed.success) {
            setInvalid(true);
            return;
          }
          setSelected(parsed.data);
        }}
      >
        <label htmlFor="visit-reference">{t('Receipt reference')}</label>
        <input
          id="visit-reference"
          autoComplete="off"
          value={reference}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'reference-error' : undefined}
          onChange={event => {
            setReference(event.target.value);
            setInvalid(false);
          }}
        />
        {invalid && (
          <p role="alert" id="reference-error">
            {t('Use a reference for this account and order.')}
          </p>
        )}
        <button type="submit">{t('Open receipt')}</button>
      </form>
      {selected && (
        <>
          <p>
            {t('Tracking')}{' '}
            <code>
              {prefix}
              {selected}
            </code>
          </p>
          <Receipt key={selected} order={order} principal={principal} onLoss={onLoss} receipt={selected} />
        </>
      )}
    </section>
  );
  return (
    <>
      {visits}
      {children?.(!!(state?.accepted || selected || reference))}
    </>
  );
}
