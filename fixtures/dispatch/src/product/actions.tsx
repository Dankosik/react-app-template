import { useState } from 'react';
import { Editor, type EditorState } from './editor';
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
    render(props: OrderActions) {
      return (
        <>
          <Editor {...props} state={editor} setState={setEditor} />
          <Visits {...props} state={visit} setState={setVisit} />
        </>
      );
    },
  };
}
