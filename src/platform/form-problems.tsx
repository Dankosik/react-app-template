import { useId, useLayoutEffect, useRef, useState } from 'react';

// Use stable control identities here, even if the form library uses positional paths.
export type FormProblem = { control?: string; message: string };

export function useFormProblems(correction: string) {
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [issues, setIssues] = useState<FormProblem[]>([]);
  const focus = useRef(false);
  useLayoutEffect(() => {
    if (!focus.current) return;
    focus.current = false;
    const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]:enabled');
    (first ?? summary.current)?.focus();
  });

  return {
    form,
    report(problems: FormProblem[]) {
      focus.current = problems.length > 0;
      setIssues(problems);
    },
    clear(...controls: string[]) {
      setIssues(previous => previous.filter(issue => !issue.control || !controls.includes(issue.control)));
    },
    field(control: string) {
      const index = issues.findIndex(issue => issue.control === control);
      const description = `${id}-error-${index}`;
      return {
        attributes: index < 0 ? {} : ({ 'aria-invalid': true, 'aria-describedby': description } as const),
        error: index < 0 ? null : <span id={description}>{issues[index]?.message}</span>,
      };
    },
    summary: issues.length > 0 && (
      <p role="alert" ref={summary} tabIndex={-1}>
        {issues
          .filter(issue => !issue.control)
          .map(issue => issue.message)
          .join(' ') || correction}
      </p>
    ),
  };
}
