import { describe, expect, it } from 'vitest';
import {
  assetSheetReducer,
  deleteReducer,
  dragTarget,
  eventCaptionReducer,
  IDLE_ROW,
  listSheetReducer,
  NO_CAPTION,
  NO_SHEET,
  NOT_SCRUBBING,
  rowTouchReducer,
  scrubReducer,
  type AssetSheet,
  type EventCaption,
  type RowTouch,
  type Scrub,
} from '../src/state/screen-state';

describe('watchlist sheets', () => {
  it('goes from the lists to a new list and closes', () => {
    expect(listSheetReducer('none', 'openLists')).toBe('lists');
    expect(listSheetReducer('lists', 'startNewList')).toBe('new-list');
    expect(listSheetReducer('lists', 'close')).toBe('none');
    expect(listSheetReducer('new-list', 'close')).toBe('none');
  });

  it('reaches a new list only through the lists, and does not go back to them', () => {
    expect(listSheetReducer('none', 'startNewList')).toBe('none');
    expect(listSheetReducer('new-list', 'openLists')).toBe('new-list');
  });
});

describe('asset sheets', () => {
  const direct = [{ kind: 'events' }, { kind: 'm2' }, { kind: 'save' }, { kind: 'marker', id: 'a' }] as const;
  const open: AssetSheet[] = [...direct, { kind: 'new-list' }];

  it.each(direct)('opens $kind from the chart', (sheet) => {
    expect(assetSheetReducer(NO_SHEET, { type: 'open', sheet })).toEqual(sheet);
  });

  it.each(open)('keeps $kind when another sheet is asked for, and closes it', (sheet) => {
    for (const other of direct) expect(assetSheetReducer(sheet, { type: 'open', sheet: other })).toBe(sheet);
    expect(assetSheetReducer(sheet, { type: 'close' })).toEqual({ kind: 'none' });
  });

  it('starts a new list only from the save sheet', () => {
    expect(assetSheetReducer({ kind: 'save' }, { type: 'startNewList' })).toEqual({ kind: 'new-list' });
    for (const sheet of [NO_SHEET, ...open].filter(({ kind }) => kind !== 'save')) {
      expect(assetSheetReducer(sheet, { type: 'startNewList' })).toBe(sheet);
    }
  });

  it('steps between events, and closes when the event leaves the chart', () => {
    const marker: AssetSheet = { kind: 'marker', id: 'a' };
    expect(assetSheetReducer(marker, { type: 'stepToMarker', id: 'b' })).toEqual({ kind: 'marker', id: 'b' });
    expect(assetSheetReducer(marker, { type: 'markerLeft' })).toEqual({ kind: 'none' });
  });

  it('ignores event changes while no event is open', () => {
    for (const sheet of [NO_SHEET, ...open].filter(({ kind }) => kind !== 'marker')) {
      expect(assetSheetReducer(sheet, { type: 'stepToMarker', id: 'b' })).toBe(sheet);
      expect(assetSheetReducer(sheet, { type: 'markerLeft' })).toBe(sheet);
    }
  });
});

describe('chart dragging', () => {
  const indexAt = (x: number) => Math.round(x / 10);
  const at50: Scrub = { kind: 'scrubbing', x: 50 };

  it('follows the finger from point to point and stops on release', () => {
    expect(scrubReducer(NOT_SCRUBBING, { type: 'drag', x: 50, indexAt })).toEqual(at50);
    expect(scrubReducer(at50, { type: 'drag', x: 61, indexAt })).toEqual({ kind: 'scrubbing', x: 61 });
    expect(scrubReducer(at50, { type: 'release' })).toEqual({ kind: 'idle' });
  });

  it('does not change within one point, or on a release without a drag', () => {
    expect(scrubReducer(at50, { type: 'drag', x: 53, indexAt })).toBe(at50);
    expect(scrubReducer(NOT_SCRUBBING, { type: 'release' })).toBe(NOT_SCRUBBING);
  });
});

it('asks before deleting a list, and can back out', () => {
  expect(deleteReducer('idle', 'ask')).toBe('confirming');
  expect(deleteReducer('confirming', 'keep')).toBe('idle');
  expect(deleteReducer('confirming', 'ask')).toBe('confirming');
  expect(deleteReducer('idle', 'keep')).toBe('idle');
});

describe('watchlist row gestures', () => {
  const lifted: RowTouch = { kind: 'dragging', symbol: 'AAPL', from: 0, over: 0, y: 0 };

  it('reveals one remove action, and a lift cancels it by taking over', () => {
    expect(rowTouchReducer(IDLE_ROW, { type: 'reveal', symbol: 'AAPL' })).toEqual({ kind: 'revealed', symbol: 'AAPL' });
    expect(rowTouchReducer({ kind: 'revealed', symbol: 'AAPL' }, { type: 'close' })).toEqual(IDLE_ROW);
    expect(rowTouchReducer({ kind: 'revealed', symbol: 'AAPL' }, { type: 'remove', symbol: 'AAPL' })).toEqual(IDLE_ROW);
    expect(rowTouchReducer(lifted, { type: 'reveal', symbol: 'NVDA' })).toBe(lifted);
  });

  it('tracks the drop target while dragging and ignores a drag with nothing lifted', () => {
    expect(rowTouchReducer(IDLE_ROW, { type: 'lift', symbol: 'AAPL', index: 0 })).toEqual(lifted);
    expect(rowTouchReducer(lifted, { type: 'drag', y: 80, count: 4 })).toEqual({
      kind: 'dragging',
      symbol: 'AAPL',
      from: 0,
      over: 1,
      y: 80,
    });
    expect(rowTouchReducer(IDLE_ROW, { type: 'drag', y: 80, count: 4 })).toBe(IDLE_ROW);
    expect(rowTouchReducer(lifted, { type: 'drop' })).toEqual(IDLE_ROW);
    expect(dragTarget(1, -80, 4)).toBe(0);
    expect(dragTarget(0, 400, 3)).toBe(2);
  });
});

describe('event caption slot', () => {
  const slot: EventCaption = { kind: 'slot' };

  it('reserves a slot once events are on the chart, then names the event under the finger', () => {
    expect(eventCaptionReducer(NO_CAPTION, { type: 'markers', count: 2 })).toEqual(slot);
    expect(eventCaptionReducer(slot, { type: 'scrub', markerId: 'fomc-1' })).toEqual({ kind: 'event', id: 'fomc-1' });
    expect(eventCaptionReducer({ kind: 'event', id: 'fomc-1' }, { type: 'scrub', markerId: null })).toEqual(slot);
    expect(eventCaptionReducer({ kind: 'event', id: 'fomc-1' }, { type: 'release' })).toEqual(slot);
  });

  it('drops the slot when the chart has no events, and ignores scrubbing then', () => {
    expect(eventCaptionReducer(slot, { type: 'markers', count: 0 })).toEqual(NO_CAPTION);
    expect(eventCaptionReducer(NO_CAPTION, { type: 'scrub', markerId: 'fomc-1' })).toEqual(NO_CAPTION);
    expect(eventCaptionReducer(NO_CAPTION, { type: 'release' })).toEqual(NO_CAPTION);
    expect(eventCaptionReducer({ kind: 'event', id: 'a' }, { type: 'markers', count: 3 })).toEqual({ kind: 'event', id: 'a' });
  });
});
