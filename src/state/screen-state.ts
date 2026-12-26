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

export const ROW_HEIGHT = 68;
export const REMOVE_WIDTH = 76;

/** Idle, a row slid open, or a row lifted for reordering. */
export type RowTouch =
  | { kind: 'idle' }
  | { kind: 'revealed'; symbol: string }
  | { kind: 'dragging'; symbol: string; from: number; over: number; y: number };

export type RowTouchAction =
  | { type: 'reveal'; symbol: string }
  | { type: 'close' }
  | { type: 'lift'; symbol: string; index: number }
  | { type: 'drag'; y: number; count: number; height?: number }
  | { type: 'drop' }
  | { type: 'remove'; symbol: string };

export const IDLE_ROW: RowTouch = { kind: 'idle' };

export function rowTouchReducer(state: RowTouch, action: RowTouchAction): RowTouch {
  switch (action.type) {
    case 'reveal':
      return state.kind === 'dragging' ? state : { kind: 'revealed', symbol: action.symbol };
    case 'close':
      return state.kind === 'revealed' ? IDLE_ROW : state;
    case 'lift':
      return { kind: 'dragging', symbol: action.symbol, from: action.index, over: action.index, y: 0 };
    case 'drag':
      return state.kind === 'dragging'
        ? { ...state, y: action.y, over: dragTarget(state.from, action.y, action.count, action.height) }
        : state;
    case 'drop':
      return IDLE_ROW;
    case 'remove':
      return state.kind === 'revealed' && state.symbol === action.symbol ? IDLE_ROW : state;
  }
}

export const dragTarget = (from: number, translationY: number, count: number, height = ROW_HEIGHT) =>
  Math.max(0, Math.min(count - 1, from + Math.round(translationY / height)));

/** Reserved caption under the price, so scrubbing onto an event never moves the chart. */
export type EventCaption = { kind: 'none' } | { kind: 'slot' } | { kind: 'event'; id: string };

export type EventCaptionAction =
  | { type: 'markers'; count: number }
  | { type: 'scrub'; markerId: string | null }
  | { type: 'release' };

export const NO_CAPTION: EventCaption = { kind: 'none' };

export function eventCaptionReducer(state: EventCaption, action: EventCaptionAction): EventCaption {
  switch (action.type) {
    case 'markers':
      if (action.count === 0) return NO_CAPTION;
      return state.kind === 'event' ? state : { kind: 'slot' };
    case 'scrub':
      if (state.kind === 'none') return state;
      return action.markerId ? { kind: 'event', id: action.markerId } : { kind: 'slot' };
    case 'release':
      return state.kind === 'none' ? state : { kind: 'slot' };
  }
}
