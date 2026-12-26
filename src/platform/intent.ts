export type Outcome<Receipt, Reason extends string> =
  | { kind: 'accepted'; receipt: Receipt }
  | { kind: 'blocked'; reason: Reason }
  | { kind: 'unknown'; reason?: Reason };

// Create once per deliberate action. Capture target, preconditions and payload together.
// Only an explicit call can recover an unknown result. The receiver must enforce the window too.
export function createIntent<Input, Receipt, Reason extends string>(
  input: Input,
  send: (input: Input, key: string, signal: AbortSignal) => Promise<Outcome<Receipt, Reason>>,
  replayWindowMs = 0,
) {
  const key = crypto.randomUUID();
  const snapshot = structuredClone(input);
  const expires = Date.now() + replayWindowMs;
  type Result = Outcome<Receipt, Reason> | { kind: 'expired' | 'unsupported' };
  let active: Promise<Result> | undefined;
  let attempted = false;

  return (signal: AbortSignal): Promise<Result> => {
    if (active) return active;
    if (attempted && !replayWindowMs) return Promise.resolve({ kind: 'unsupported' });
    if (attempted && Date.now() >= expires) return Promise.resolve({ kind: 'expired' });
    attempted = true;
    active = Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return send(structuredClone(snapshot), key, signal);
      })
      .catch((): Result => ({ kind: 'unknown' }))
      .then(result => {
        if (result.kind === 'unknown') active = undefined;
        return result;
      });
    return active;
  };
}
