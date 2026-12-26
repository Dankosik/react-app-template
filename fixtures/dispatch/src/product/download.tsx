import { useLayoutEffect, useRef, useState } from 'react';
import { download } from '../platform/download';
import { useLocale } from './locale';
import type { OrderActions } from './work-order';

// Dispatch supplies one UTF-8 extended parameter. Ignore every other naming scheme.
function reportName(headers: Headers) {
  const fallback = 'report-42.txt';
  const disposition = headers.get('Content-Disposition');
  const prefix = "attachment; filename*=UTF-8''";
  if (!disposition?.startsWith(prefix)) return fallback;
  try {
    const name = decodeURIComponent(disposition.slice(prefix.length));
    return /^Bericht-[\p{L}\p{N}-]{1,48}\.txt$/u.test(name) ? name : fallback;
  } catch {
    return fallback;
  }
}

export function ReportDownload({ order, principal, onLoss }: OrderActions) {
  const { t } = useLocale();
  const active = useRef<AbortController | null>(null);
  const [state, setState] = useState<'idle' | 'pending' | 'failed' | 'offered'>('idle');
  // The visit and work order are keyed by workspace, number and principal.
  useLayoutEffect(() => () => active.current?.abort(), []);

  async function toggle() {
    if (active.current) {
      active.current.abort();
      active.current = null;
      setState('idle');
      return;
    }
    const attempt = new AbortController();
    active.current = attempt;
    setState('pending');
    const { workspace, number } = order;
    const result = await download(`/api/workspaces/${workspace}/orders/${number}/report`, {
      headers: { 'X-Principal': principal },
      signal: attempt.signal,
      timeoutMs: 10000,
      mediaType: 'text/plain',
      maxBytes: 65536,
      filename: reportName,
      accept: bytes => {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        const prefix = `Dispatch ${workspace}/${number}\n`;
        return text.startsWith(prefix) && text.endsWith('\n') && text.slice(prefix.length).trim() !== '';
      },
    });
    if (attempt.signal.aborted) return;
    active.current = null;
    if (typeof result === 'object') {
      if (result.status === 401) return onLoss('expired');
      if (result.status === 403) return onLoss('denied');
      setState('failed');
    } else {
      setState(result);
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void toggle()}>
        {t(state === 'pending' ? 'Cancel download' : 'Download report')}
      </button>
      {state === 'failed' && <p role="alert">{t('Couldn’t download the report. Try again.')}</p>}
      {state === 'offered' && <p role="status">{t('Report offered to your browser.')}</p>}
    </div>
  );
}
