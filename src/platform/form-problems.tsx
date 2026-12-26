import { useId, useLayoutEffect, useRef, useState } from 'react';

// Use stable control identities here, even if the form library uses positional paths.
export type FormProblem = { control?: string; message: string };

export function useFormProblems(fallbackSummary: string, describe = (message: string) => message) {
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
      const problem = issues[index];
      const description = `${id}-error-${index}`;
      return {
        attributes: problem ? ({ 'aria-invalid': true, 'aria-describedby': description } as const) : {},
        error: problem && <span id={description}>{describe(problem.message)}</span>,
      };
    },
    summary: issues.length > 0 && (
      <p role="alert" ref={summary} tabIndex={-1}>
        {issues
          .filter(issue => !issue.control)
          .map(issue => describe(issue.message))
          .join(' ') || fallbackSummary}
      </p>
    ),
  };
}
