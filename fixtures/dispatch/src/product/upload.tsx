import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import * as z from 'zod/mini';
import { requestWithSession } from '../platform/browser-session';
import { useUpload } from '../platform/upload';
import { useLocale } from './locale';
import { problemBody } from './orders';
import type { OrderActions } from './work-order';

function receipt(upload: string, status: number, body: unknown) {
  if (status === 200) return z.object({ upload: z.literal(upload), id: z.uuid() }).parse(body);
  if (status === 401) return 'expired';
  if (status === 403) return 'denied';
  const error = problemBody.parse(body);
  if (status !== error.status) return;
  if (status === 413 && error.code === 'too_large') return 'Choose a photo up to 1 MiB.';
  if (status === 415 && error.code === 'unsupported_file') return 'Choose a PNG photo.';
  return undefined;
}

export function Upload({ order: { workspace, number }, principal, onLoss }: OrderActions) {
  const { t, locale } = useLocale();
  const url = `/api/workspaces/${workspace}/orders/${number}/attachments`;
  const headers = { 'X-Principal': principal };
  const query = useQuery({
    queryKey: ['orders', principal, workspace, 'attachments', number],
    enabled: false,
    gcTime: 0,
    networkMode: 'always',
    queryFn: ({ signal }) =>
      requestWithSession(url, { method: 'GET', signal, headers, timeoutMs: 10000 }, (status, body) => {
        if (status === 401) return 'expired' as const;
        if (status === 403) return 'denied' as const;
        if (status !== 200) throw new Error();
        return z
          .object({
            workspace: z.literal(workspace),
            number: z.literal(number),
            pending: z.boolean(),
            items: z.array(z.object({ id: z.uuid(), size: z.int().check(z.positive()) })),
          })
          .parse(body);
      }),
  });
  const section = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [checking, setChecking] = useState(false);
  const [invalid, setInvalid] = useState('');
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState<string>();
  const { send, sending, cancel } = useUpload();
  const list = typeof query.data === 'object' && !query.isError ? query.data : undefined;
  const locked = !list || list.pending || checking || sending;

  useEffect(() => {
    if (invalid) input.current?.focus();
  }, [invalid]);

  async function check(id = attempt) {
    setChecking(true);
    const { data, isError } = await query.refetch();
    if (!section.current) return;
    setChecking(false);
    if (isError || !data) return;
    if (typeof data === 'string') return onLoss(data);
    if (id && data.items.some(item => item.id === id)) {
      if (input.current) input.current.value = '';
      setAttempt(undefined);
      setMessage('Photo attached.');
    } else if (id && !data.pending) {
      setMessage('No new photo confirmed. Review the list before trying again.');
    }
  }

  function submit() {
    if (locked) return;
    const file = input.current?.files?.[0];
    setMessage('');
    if (!file) {
      setInvalid('Choose a photo first.');
      input.current?.focus();
      return;
    }
    const id = crypto.randomUUID();
    setInvalid('');
    void send(
      file,
      {
        url,
        headers: { ...headers, 'X-Upload-ID': id, 'X-CSRF': '1' },
        timeoutMs: 30000,
        decode: (status, body) => receipt(id, status, body),
      },
      result => {
        if (result === 'denied' || result === 'expired') return onLoss(result);
        if (typeof result === 'string') return setInvalid(result);
        setMessage(result ? 'Photo attached.' : 'Upload interrupted. Outcome unknown.');
        const expected = result?.id ?? id;
        setAttempt(expected);
        void check(expected);
      },
    );
  }

  const open = checking || !query.isPending;
  return (
    <section ref={section} aria-label={t('Attachments')}>
      <button type="button" disabled={sending || checking} onClick={() => void check()}>
        {t(open ? 'Check attachments' : 'Show attachments')}
      </button>
      {open && (
        <>
          {checking && <p role="status">{t('Checking attachments…')}</p>}
          {query.isError && (
            <p role="alert">{t('Couldn’t verify attachments. Check again before uploading.')}</p>
          )}
          {list && !checking && (
            <>
              <p>
                {t('Attached photos')} · {list.items.length.toLocaleString(locale)}
              </p>
              <ul aria-label={t('Attached photos')}>
                {list.items.map(item => (
                  <li key={item.id}>
                    PNG · {item.size.toLocaleString(locale)} {t('bytes')}
                  </li>
                ))}
              </ul>
              {list.pending && <p role="status">{t('Transfer still pending. Check attachments again.')}</p>}
            </>
          )}
          <label htmlFor="photo">{t('Site photo')}</label>
          <input
            id="photo"
            type="file"
            accept="image/png"
            autoComplete="off"
            disabled={locked}
            style={{ display: 'block', maxWidth: '100%' }}
            ref={input}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={invalid ? 'photo-help photo-error' : 'photo-help'}
            onChange={() => {
              setInvalid('');
              setMessage('');
              setAttempt(undefined);
            }}
          />
          <p id="photo-help">{t('PNG up to 1 MiB. Identical photos appear only once.')}</p>
          {invalid && (
            <p id="photo-error" role="alert">
              {t(invalid)}
            </p>
          )}
          {message && <p role="status">{t(message)}</p>}
          {sending ? (
            <div className="actions">
              <progress aria-label={t('Uploading photo')} />
              <button type="button" onClick={cancel}>
                {t('Cancel upload')}
              </button>
            </div>
          ) : (
            <button type="button" disabled={locked} onClick={submit}>
              {t('Upload photo')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
