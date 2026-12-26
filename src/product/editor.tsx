import { Dialog } from '@base-ui/react/dialog';
import { useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { Artwork } from './artwork';
import { collection, labels, type Print, type Status, saveReview, status } from './collection';

export function Editor({
  print,
  onSaved,
  returnTo,
}: {
  print: Print;
  onSaved: (decision: Status) => void;
  returnTo: () => HTMLElement | null;
}) {
  const client = useQueryClient();
  const [decision, setDecision] = useState(print.status);
  const [note, setNote] = useState(print.note);
  const [failed, setFailed] = useState(false);

  function save() {
    const next = { status: decision, note };
    try {
      saveReview(print.id, next);
    } catch {
      setFailed(true);
      return;
    }
    client.setQueryData(collection.queryKey, rows =>
      rows?.map(row => (row.id === print.id ? { ...row, ...next } : row)),
    );
    onSaved(decision);
  }

  return (
    <Dialog.Portal>
      <Dialog.Backdrop className="fixed inset-0 bg-black/45" />
      <Dialog.Popup finalFocus={returnTo} className="editor">
        <div className="flex items-start justify-between gap-4">
          <div>
            <Dialog.Title className="text-2xl font-bold tracking-tight">{print.title}</Dialog.Title>
            <Dialog.Description className="muted text-sm">
              Print {print.id} · {print.size} · Saved in this browser
            </Dialog.Description>
          </div>
          <Dialog.Close className="icon" aria-label="Close review">
            <X />
          </Dialog.Close>
        </div>
        <div className="preview">
          <Artwork art={print.art} />
        </div>
        <form
          className="grid gap-5"
          onSubmit={event => {
            event.preventDefault();
            save();
          }}
        >
          <fieldset>
            <legend className="label mb-2">Decision</legend>
            <div className="decisions">
              {status.options.map(option => (
                <label key={option}>
                  <input
                    type="radio"
                    name="decision"
                    value={option}
                    checked={decision === option}
                    onChange={() => setDecision(option)}
                  />
                  {labels[option]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="label">
            Review note <span className="muted font-normal">· Optional</span>
            <textarea
              maxLength={800}
              rows={3}
              value={note}
              onChange={event => setNote(event.target.value)}
              placeholder="Add feedback for the next proof…"
            />
          </label>
          {failed && (
            <p role="alert">
              Couldn’t save in this browser. Check site storage and try again. Your edits are still here.
            </p>
          )}
          <div className="flex justify-end gap-3">
            <Dialog.Close className="secondary">Cancel</Dialog.Close>
            <button type="submit" className="primary">
              <Check />
              Save review
            </button>
          </div>
        </form>
      </Dialog.Popup>
    </Dialog.Portal>
  );
}
