/** Header editor sheet: closed, listing the strip, or adding a symbol. */

export type HeaderEditor = 'closed' | 'editing' | 'adding';
export type HeaderEditorAction = 'open' | 'add' | 'doneAdding' | 'close';

export function headerEditorReducer(state: HeaderEditor, action: HeaderEditorAction): HeaderEditor {
  switch (action) {
    case 'open':
      return state === 'closed' ? 'editing' : state;
    case 'add':
      return state === 'editing' ? 'adding' : state;
    case 'doneAdding':
      return state === 'adding' ? 'editing' : state;
    case 'close':
      return 'closed';
  }
}
