import { useForm } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import { type Dispatch, type SetStateAction, useLayoutEffect, useRef, useState } from 'react';
import { useFormProblems } from '../platform/form-problems';
import { Conflict, type Edit, EditProblem, matches, saveOrder, validate } from './edit-order';
import { useLocale } from './locale';
import { accessLoss, orderFailure } from './orders';
import { orderQueries } from './reads';
import type { OrderActions } from './work-order';
import './editor.css';

export type EditorState = {
  version: number;
  draft: Edit;
  dirty: boolean;
  review?: 'conflict' | 'unknown';
};

type Props = OrderActions & {
  state: EditorState | undefined;
  setState: Dispatch<SetStateAction<EditorState | undefined>>;
};

export function Editor({ state, setState, ...props }: Props) {
  const { t } = useLocale();
  const [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (!state && restoreFocus.current) {
      trigger.current?.focus();
      restoreFocus.current = false;
    }
  }, [state]);
  function open() {
    const { version, title, priority, windows } = props.order;
    setNotice('');
    setState({ version, draft: { title, priority, windows }, dirty: false });
  }
  return (
    <div className="order-editor">
      <button type="button" ref={trigger} hidden={!!state} onClick={open}>
        {t('Edit order')}
      </button>
      {notice && <p role="status">{t(notice)}</p>}
      {state && (
        <OrderForm
          {...props}
          state={state}
          setState={setState}
          close={message => {
            setState(undefined);
            setNotice(message);
            restoreFocus.current = true;
          }}
        />
      )}
    </div>
  );
}

function ExampleFee() {
  const { t, locale } = useLocale();
  const instant = '2030-01-31T23:30:00Z';
  const cents = 123456;
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: 'Europe/Berlin',
    dateStyle: 'long',
    timeStyle: 'short',
  });
  const fee = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });
  return (
    <p>
      {t('Example fee')} · {fee.format(cents / 100)} ·{' '}
      <time dateTime={instant}>{date.format(new Date(instant))}</time> ({t('Berlin time')})
    </p>
  );
}

function OrderForm({
  order,
  principal,
  onLoss,
  state,
  setState,
  close,
}: Props & {
  state: EditorState;
  close: (message: string) => void;
}) {
  const { t } = useLocale();
  const cache = useQueryClient();
  const problems = useFormProblems(t('Check the highlighted fields.'), t);
  const [pending, setPending] = useState(false);
  const [checked, setChecked] = useState<number>();
  const [checking, setChecking] = useState(false);
  const [initial] = useState(state.draft);
  const form = useForm({
    defaultValues: initial,
    listeners: {
      onChange: ({ formApi }) => setState({ ...state, dirty: true, draft: formApi.state.values }),
    },
  });
  const active = useRef(false);
  const saving = useRef(false);
  const focus = useRef<string | null>('title');
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (!focus.current) return;
    const target = problems.form.current?.elements.namedItem(focus.current);
    if (target instanceof HTMLElement) target.focus();
    focus.current = null;
  });

  function discard() {
    if (pending) {
      if (window.confirm(t('Close this draft? The save can still take effect.')))
        close('Closed during save. Refresh to check the order.');
    } else if (!state.dirty || window.confirm(t('Discard this draft?'))) {
      close('');
    }
  }

  async function check() {
    const { detail } = orderQueries(principal, { workspace: order.workspace, number: order.number });
    setChecking(true);
    // A receipt shares this order's scope but has its own read in progress.
    await cache.cancelQueries({ queryKey: detail.queryKey, exact: true });
    if (!active.current) return;
    try {
      const current = await cache.fetchQuery({ ...detail, staleTime: 0 });
      setChecked(current.version);
    } catch {
      // The order screen owns refresh failures and access loss.
      setChecked(undefined);
    } finally {
      setChecking(false);
    }
  }

  async function submit(version: number) {
    if (saving.current) return;
    const draft = form.state.values;
    const issues = validate(draft);
    problems.report(issues);
    if (issues.length) return;
    saving.current = true;
    focus.current = 'cancel';
    setPending(true);
    setChecked(undefined);
    // A session recheck can unmount this form before we see the result.
    const submitted = { version, draft, dirty: true };
    setState({ ...submitted, review: 'unknown' });
    try {
      await saveOrder(cache, { principal, order, onLoss }, version, draft);
      if (active.current) close('Order saved.');
    } catch (error) {
      if (!active.current) return;
      if (accessLoss(orderFailure(error)) === 'expired') {
        setState(submitted);
      } else if (error instanceof EditProblem) {
        setState(submitted);
        problems.report(error.issues);
      } else if (error instanceof Conflict) {
        setState({ ...submitted, review: 'conflict' });
        void check();
      }
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  const title = problems.field('title');
  const review = !pending && state.review;
  return (
    <form
      ref={problems.form}
      autoComplete="off"
      noValidate
      aria-label={t('Edit work order')}
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          discard();
        }
      }}
      onSubmit={event => {
        event.preventDefault();
        if (!review) void submit(state.version);
      }}
    >
      <h2>
        {t(review ? 'Submitted draft' : 'Edit order')} · {t('Version')} {state.version}
      </h2>
      <p>{t('Leaving this order, reloading or signing out clears your draft.')}</p>
      <ExampleFee />
      {problems.summary}
      <fieldset disabled={pending || !!review}>
        <form.Field name="title">
          {field => (
            <label>
              {t('Title')}
              <input
                name="title"
                value={field.state.value}
                {...title.attributes}
                onChange={event => {
                  field.handleChange(event.currentTarget.value);
                  problems.clear('title');
                }}
              />
            </label>
          )}
        </form.Field>
        {title.error}
        <form.Field name="priority">
          {field => (
            <label>
              {t('Priority')}
              <select
                value={field.state.value}
                onChange={event =>
                  field.handleChange(event.currentTarget.value === 'urgent' ? 'urgent' : 'normal')
                }
              >
                <option value="normal">{t('Normal')}</option>
                <option value="urgent">{t('Urgent')}</option>
              </select>
            </label>
          )}
        </form.Field>
        <form.Field name="windows" mode="array">
          {windows => {
            const rows = windows.state.value;
            return (
              <>
                {rows.map(({ id }, index) => {
                  const start = `start/${id}`;
                  const end = `end/${id}`;
                  function move(to: number) {
                    focus.current = start;
                    windows.moveValue(index, to);
                  }
                  return (
                    <fieldset key={id}>
                      <legend>
                        {t('Contact window')} {index + 1}
                      </legend>
                      <div className="actions">
                        {(['start', 'end'] as const).map(time => {
                          const name = `${time}/${id}`;
                          const problem = problems.field(name);
                          return (
                            <form.Field key={time} name={`windows[${index}].${time}`}>
                              {field => (
                                <div>
                                  <label>
                                    {t(time === 'start' ? 'Start' : 'End')}
                                    <input
                                      name={name}
                                      type="time"
                                      value={field.state.value}
                                      {...problem.attributes}
                                      onChange={event => {
                                        field.handleChange(event.currentTarget.value);
                                        if (time === 'start') {
                                          const finish = form.state.values.windows[index]?.end;
                                          if (finish && finish > event.currentTarget.value)
                                            problems.clear(start, end);
                                          else problems.clear(start);
                                        } else problems.clear(end);
                                      }}
                                    />
                                  </label>
                                  {problem.error}
                                </div>
                              )}
                            </form.Field>
                          );
                        })}
                      </div>
                      <div className="actions">
                        {index > 0 && (
                          <button type="button" onClick={() => move(index - 1)}>
                            {t('Move up')}
                          </button>
                        )}
                        {index < rows.length - 1 && (
                          <button type="button" onClick={() => move(index + 1)}>
                            {t('Move down')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const next = rows[index + 1] ?? rows[index - 1];
                            focus.current = next ? `start/${next.id}` : 'add';
                            problems.clear(start, end);
                            void windows.removeValue(index);
                          }}
                        >
                          {t('Remove')}
                        </button>
                      </div>
                    </fieldset>
                  );
                })}
                <button
                  type="button"
                  name="add"
                  onClick={() => {
                    const id = crypto.randomUUID();
                    focus.current = `start/${id}`;
                    windows.pushValue({ id, start: '', end: '' });
                  }}
                >
                  {t('Add window')}
                </button>
              </>
            );
          }}
        </form.Field>
      </fieldset>
      {pending && <p role="status">{t('Saving order…')}</p>}
      {review && (
        <>
          <p role="alert">
            {t(
              review === 'conflict'
                ? 'Another edit changed this order.'
                : 'Save unconfirmed. Compare the order before deciding what to do.',
            )}
          </p>
          {checking ? (
            <p role="status">{t('Checking order…')}</p>
          ) : checked === order.version ? (
            <>
              <h3>
                {t('Current order')} · {t('Version')} {order.version}
              </h3>
              <p>
                {order.title} · {t(order.priority)}
              </p>
              <p>
                {order.windows.map(row => `${row.start}–${row.end}`).join(', ') || t('No contact windows')}
              </p>
              {matches(order, state.draft) ? (
                <p>{t('The current values match your draft. No further change is needed.')}</p>
              ) : (
                <button type="button" onClick={() => void submit(checked)}>
                  {t('Replace version')} {checked} {t('with my draft')}
                </button>
              )}
            </>
          ) : (
            <button type="button" onClick={() => void check()}>
              {t('Check latest order')}
            </button>
          )}
        </>
      )}
      <div className="actions">
        {!review && (
          <button type="submit" disabled={pending}>
            {t('Save changes')}
          </button>
        )}
        <button type="button" name="cancel" onClick={discard}>
          {t(review ? 'Discard draft' : 'Cancel')}
        </button>
      </div>
    </form>
  );
}
