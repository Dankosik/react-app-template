import { Dialog } from '@base-ui/react/dialog';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { ArrowRight, Download, HardDrive, LayoutGrid, List, Search, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Artwork } from './artwork';
import { collection, labels, type Print, status } from './collection';
import { Editor } from './editor';
import mark from './mark.svg';

function exportReviews(prints: Print[]) {
  const link = document.createElement('a');
  const data = prints.map(({ id, title, status, note }) => ({ id, title, status, note }));
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  link.download = 'print-reviews.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Gallery() {
  const result = useQuery(collection);
  return (
    <>
      <header className="masthead">
        <div className="shell flex h-18 items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-[22px] font-bold tracking-[-.05em]">
            <img width="34" height="34" src={mark} alt="" />
            Proofroom
          </div>
          <div className="flex items-center gap-5">
            <span className="muted hidden items-center gap-2 text-sm sm:flex">
              <HardDrive size={17} />
              Local workspace
            </span>
            {result.data && (
              <button className="secondary" type="button" onClick={() => exportReviews(result.data)}>
                <Download /> Export<span className="hidden sm:inline">reviews</span>
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="shell">
        {result.data === undefined ? (
          <div className="py-16">
            <h1>Print review</h1>
            {result.isError ? (
              <div className="mt-5 grid justify-items-start gap-4">
                <p role="alert">Couldn’t open the collection. Check your connection and browser storage.</p>
                <button type="button" className="secondary" onClick={() => void result.refetch()}>
                  Try again
                </button>
              </div>
            ) : (
              <p role="status">Loading prints…</p>
            )}
          </div>
        ) : (
          <Board prints={result.data} />
        )}
      </main>
    </>
  );
}

function Board({ prints }: { prints: Print[] }) {
  const filters = useSearch({ from: '/' });
  const navigate = useNavigate({ from: '/' });
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Print>();
  const trigger = useRef<HTMLElement | null>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = filters.view === 'list';
  const matches = prints.filter(print => print.title.toLowerCase().includes(query.trim().toLowerCase()));
  const visible = matches.filter(print => !filters.status || print.status === filters.status);
  const next = visible.find(print => print.status === 'pending');

  function open(print: Print, button: HTMLElement) {
    trigger.current = button;
    setSelected(print);
  }

  return (
    <>
      <div className="title-row">
        <div>
          <div className="eyebrow">
            Studio collection <span>/</span> Vol. 01
          </div>
          <h1 tabIndex={-1} ref={heading}>
            Print review
          </h1>
        </div>
        {next && (
          <button
            type="button"
            ref={nextButton}
            className="primary"
            onClick={event => open(next, event.currentTarget)}
          >
            Review next
            <ArrowRight />
          </button>
        )}
      </div>

      <div className="toolbar">
        <fieldset aria-label="Filter by decision" className="filters">
          {[undefined, ...status.options].map(option => (
            <button
              key={option ?? 'all'}
              type="button"
              aria-pressed={filters.status === option}
              onClick={() => void navigate({ search: { ...filters, status: option } })}
            >
              {option ? labels[option] : 'All prints'}
              <span>{option ? matches.filter(print => print.status === option).length : matches.length}</span>
            </button>
          ))}
        </fieldset>
        <div className="tools">
          <label className="search">
            <Search />
            <input
              ref={input}
              type="search"
              placeholder="Search prints"
              aria-label="Search prints"
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
          </label>
          {query && (
            <button
              type="button"
              className="clear"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                input.current?.focus();
              }}
            >
              <X />
            </button>
          )}
          <fieldset className="views" aria-label="Layout">
            <button
              type="button"
              className="icon"
              aria-pressed={!list}
              aria-label="Grid view"
              onClick={() => void navigate({ search: { ...filters, view: undefined } })}
            >
              <LayoutGrid />
            </button>
            <button
              type="button"
              className="icon"
              aria-pressed={list}
              aria-label="List view"
              onClick={() => void navigate({ search: { ...filters, view: 'list' } })}
            >
              <List />
            </button>
          </fieldset>
        </div>
      </div>
      <p className="sr-only" role="status">
        {visible.length} prints shown
      </p>
      {visible.length > 0 ? (
        <ul className={list ? 'rows' : 'tiles'}>
          {visible.map(print => (
            <li key={print.id}>
              <button
                type="button"
                className="proof"
                aria-haspopup="dialog"
                onClick={event => open(print, event.currentTarget)}
              >
                <Artwork art={print.art} />
                <span className="caption">
                  <span className="name">{print.title}</span>
                  <span className="state" data-state={print.status}>
                    {labels[print.status]}
                  </span>
                  <span className="meta">
                    No. {print.id} <span>·</span> {print.size}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="my-20 text-center">
          {prints.length === 0 ? (
            <p>No prints in this collection.</p>
          ) : (
            <>
              <p className="mb-4 text-xl font-bold">No matching prints</p>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setQuery('');
                  void navigate({ search: { view: filters.view } });
                  input.current?.focus();
                }}
              >
                Clear filters
              </button>
            </>
          )}
        </div>
      )}
      <Dialog.Root
        open={!!selected}
        disablePointerDismissal
        onOpenChange={open => {
          if (!open) setSelected(undefined);
        }}
      >
        {selected && (
          <Editor
            key={selected.id}
            print={selected}
            onSaved={decision => {
              if (
                decision !== selected.status &&
                (filters.status || trigger.current === nextButton.current)
              ) {
                trigger.current = heading.current;
              }
              setSelected(undefined);
            }}
            returnTo={() => (trigger.current?.isConnected ? trigger.current : heading.current)}
          />
        )}
      </Dialog.Root>
    </>
  );
}
