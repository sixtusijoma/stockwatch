import { describe, expect, it } from 'vitest';
import { headerEditorReducer } from '../src/logic/header-editor';

describe('headerEditorReducer', () => {
  it('opens, adds, and closes', () => {
    expect(headerEditorReducer('closed', 'open')).toBe('editing');
    expect(headerEditorReducer('editing', 'add')).toBe('adding');
    expect(headerEditorReducer('adding', 'doneAdding')).toBe('editing');
    expect(headerEditorReducer('adding', 'close')).toBe('closed');
  });

  it('ignores actions that do not belong in the current step', () => {
    expect(headerEditorReducer('closed', 'add')).toBe('closed');
    expect(headerEditorReducer('editing', 'doneAdding')).toBe('editing');
    expect(headerEditorReducer('adding', 'open')).toBe('adding');
    expect(headerEditorReducer('editing', 'open')).toBe('editing');
  });
});
