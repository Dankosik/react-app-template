import { useState } from 'react';
import { Editor, type EditorState } from './editor';
import type { OrderActions } from './work-order';

export function useActions() {
  const [editor, setEditor] = useState<EditorState>();
  return {
    clear() {
      setEditor(undefined);
    },
    render(props: OrderActions) {
      return <Editor {...props} state={editor} setState={setEditor} />;
    },
  };
}
