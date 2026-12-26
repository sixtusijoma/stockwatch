import { describe, expect, it } from 'vitest';
import {
  assetSheetReducer,
  deleteReducer,
  listSheetReducer,
  NO_SHEET,
  NOT_SCRUBBING,
  scrubReducer,
  type AssetSheet,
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
