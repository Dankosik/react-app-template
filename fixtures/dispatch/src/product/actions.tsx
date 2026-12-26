import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { hasChangedEntry } from '../platform/recovery';
import { Editor, type EditorState } from './editor';
import { useLocale } from './locale';
import { queueScreen } from './queue-screen';
import { type VisitState, Visits } from './visits';
import type { OrderActions } from './work-order';

export function useActions() {
  const [editor, setEditor] = useState<EditorState>();
  const [visit, setVisit] = useState<VisitState>();
  return {
    clear() {
      setEditor(undefined);
      setVisit(undefined);
    },
    render(props: OrderActions, hasNote: boolean) {
      return (
        <>
          <Editor {...props} state={editor} setState={setEditor} />
          <Visits {...props} state={visit} setState={setVisit}>
            {hasReference => (
              <OpenQueue
                workspace={props.order.workspace}
                dirty={!!(hasNote || editor?.dirty || visit?.note || hasReference)}
                hasReference={hasReference}
                unresolved={!!visit?.intent}
              />
            )}
          </Visits>
        </>
      );
    },
  };
}

type Props = {
  workspace: string;
  dirty: boolean;
  hasReference: boolean;
  unresolved: boolean;
};

function OpenQueue({ workspace, dirty, hasReference, unresolved }: Props) {
  const { t } = useLocale();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState<'idle' | 'loading' | 'confirm' | 'changed' | 'failed'>('idle');
  function leave(reloadDocument: boolean) {
    void navigate({ to: '/workspaces/$workspace/orders', params: { workspace }, reloadDocument });
  }

  // Decide with the live draft, including edits made while the module was loading.
  const ready = useEffectEvent(() => {
    if (dirty || unresolved) setStep('confirm');
    else leave(false);
  });
  useEffect(() => {
    if (step !== 'loading') return;
    const controller = new AbortController();
    const { signal } = controller;
    void client.fetchQuery(queueScreen).then(
      () => {
        if (!signal.aborted) ready();
      },
      async () => {
        if (signal.aborted) return;
        const changed = await hasChangedEntry(AbortSignal.any([signal, AbortSignal.timeout(10000)]));
        if (!signal.aborted) setStep(changed ? 'changed' : 'failed');
      },
    );
    return () => controller.abort();
  }, [client, step]);

  const reload = step === 'changed' || step === 'failed';
  const decide = reload || step === 'confirm';
  return (
    <div>
      {step === 'loading' && <p role="status">{t('Loading queue…')}</p>}
      {reload && (
        <p role="alert">
          {t(
            step === 'changed'
              ? 'The app version changed. Reload to open the queue.'
              : 'Couldn’t open the queue. Check your connection before reloading.',
          )}
        </p>
      )}
      {decide && (dirty || unresolved) && (
        <p role="status">
          {unresolved
            ? t('Check the visit request before leaving.')
            : t('Leaving clears unsaved work. Submitted changes can still take effect.')}{' '}
          {hasReference && t('Copy your receipt reference before leaving.')}
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={() => setStep(step === 'idle' ? 'loading' : 'idle')}>
          {t(step === 'idle' ? 'Open queue' : 'Stay on this order')}
        </button>
        {decide && !unresolved && (
          <button type="button" onClick={() => leave(reload)}>
            {t(
              reload
                ? dirty
                  ? 'Discard and reload queue'
                  : 'Reload queue'
                : dirty
                  ? 'Discard and open queue'
                  : 'Continue to queue',
            )}
          </button>
        )}
      </div>
    </div>
  );
}
