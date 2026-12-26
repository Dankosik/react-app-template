import type { QueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { createReporter } from '../platform/diagnostics';
import { useLocale } from './locale';
import { orderFailure } from './orders';

const categories = ['route-failure', 'orders-unavailable', 'orders-denied', 'stream-interrupted'] as const;
type Category = (typeof categories)[number];

export function createDiagnostics(client: QueryClient) {
  let send: ((category: Category) => void) | undefined;

  function enable(show: (reference: string) => void) {
    const lifetime = new AbortController();
    const report = createReporter({
      destination: '/api/diagnostics',
      release: 'dispatch-6',
      categories,
      signal: lifetime.signal,
    });
    send = category => {
      const reference = report(category);
      if (reference) show(reference);
    };
    const unsubscribe = client.getQueryCache().subscribe(event => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      const failure = orderFailure(event.action.error);
      if (failure === 'service_unavailable') send?.('orders-unavailable');
      if (failure === 'forbidden') send?.('orders-denied');
    });
    return () => {
      send = undefined;
      unsubscribe();
      lifetime.abort();
    };
  }

  return {
    consent: <Consent enable={enable} />,
    routeFailure: () => send?.('route-failure'),
    streamInterrupted: () => send?.('stream-interrupted'),
  };
}

function Consent({ enable }: { enable: (show: (reference: string) => void) => () => void }) {
  const { t } = useLocale();
  const [enabled, setEnabled] = useState(false);
  const [latest, setLatest] = useState('');
  useEffect(() => {
    if (enabled) return enable(setLatest);
  }, [enabled, enable]);
  return (
    <footer style={{ maxWidth: '40rem', margin: 'auto', padding: '1.25rem', overflowWrap: 'anywhere' }}>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={event => {
            setEnabled(event.target.checked);
            setLatest('');
          }}
        />{' '}
        {t('Send error reports until reload')}
      </label>
      <p>{t('Only the release, error category and a random reference go to this site.')}</p>
      {latest && (
        <p>
          {t('Latest report reference')} · {latest}
        </p>
      )}
    </footer>
  );
}
