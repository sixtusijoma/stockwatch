/** Short-lived state of the screens. Each reducer ignores actions that make no sense in its current state. */

export type ListSheet = 'none' | 'lists' | 'new-list';
export type ListSheetAction = 'openLists' | 'startNewList' | 'close';

export function listSheetReducer(sheet: ListSheet, action: ListSheetAction): ListSheet {
  switch (action) {
    case 'openLists':
      return sheet === 'none' ? 'lists' : sheet;
    case 'startNewList':
      return sheet === 'lists' ? 'new-list' : sheet;
    case 'close':
      return 'none';
  }
}

type DirectSheet = { kind: 'events' } | { kind: 'm2' } | { kind: 'save' } | { kind: 'marker'; id: string };

export type AssetSheet = { kind: 'none' } | { kind: 'new-list' } | DirectSheet;
export type AssetSheetAction =
  | { type: 'open'; sheet: DirectSheet }
  | { type: 'startNewList' }
  | { type: 'stepToMarker'; id: string }
  /** The inspected event is no longer on the chart, for example after a refresh. */
  | { type: 'markerLeft' }
  | { type: 'close' };

export const NO_SHEET: AssetSheet = { kind: 'none' };

export function assetSheetReducer(sheet: AssetSheet, action: AssetSheetAction): AssetSheet {
  switch (action.type) {
    case 'open':
      return sheet.kind === 'none' ? action.sheet : sheet;
    case 'startNewList':
      return sheet.kind === 'save' ? { kind: 'new-list' } : sheet;
    case 'stepToMarker':
      return sheet.kind === 'marker' ? { kind: 'marker', id: action.id } : sheet;
    case 'markerLeft':
      return sheet.kind === 'marker' ? NO_SHEET : sheet;
    case 'close':
      return NO_SHEET;
  }
}

/** Idle, or following a finger at horizontal position `x`. */
export type Scrub = { kind: 'idle' } | { kind: 'scrubbing'; x: number };
export type ScrubAction = { type: 'drag'; x: number; indexAt: (x: number) => number } | { type: 'release' };

export const NOT_SCRUBBING: Scrub = { kind: 'idle' };

/** Moves only when the finger reaches another point, so small movements don't redraw the chart. */
export function scrubReducer(scrub: Scrub, action: ScrubAction): Scrub {
  if (action.type === 'release') return NOT_SCRUBBING;
  const { x, indexAt } = action;
  return scrub.kind === 'scrubbing' && indexAt(scrub.x) === indexAt(x) ? scrub : { kind: 'scrubbing', x };
}

export type DeleteStep = 'idle' | 'confirming';
export type DeleteAction = 'ask' | 'keep';

export const deleteReducer = (_step: DeleteStep, action: DeleteAction): DeleteStep =>
  action === 'ask' ? 'confirming' : 'idle';
