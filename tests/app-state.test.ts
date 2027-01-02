import { describe, expect, it } from 'vitest';
import { addEthBtcOnce, appReducer, STARTER, type AppAction, type AppState, type Saved } from '../src/state/app-state';

const saved: Saved = {
  ...STARTER,
  lists: [
    { id: 'a', name: 'A', symbols: ['X', 'Y', 'Z'] },
    { id: 'b', name: 'B', symbols: [] },
  ],
  activeId: 'a',
  addedEthBtc: true,
};
const ready: AppState = { status: 'ready', saved };
const run = (...actions: AppAction[]) => actions.reduce(appReducer, ready);
const savedAfter = (...actions: AppAction[]) => {
  const state = run(...actions);
  if (state.status !== 'ready') throw new Error('expected ready');
  return state.saved;
};

describe('reading storage', () => {
  it('starts with the starter list only when nothing was saved', () => {
    expect(appReducer({ status: 'loading' }, { type: 'loaded', saved: null })).toEqual({ status: 'ready', saved: STARTER });
    expect(appReducer({ status: 'loading' }, { type: 'loaded', saved })).toEqual(ready);
  });

  it('retries from a failure', () => {
    const failed = appReducer({ status: 'loading' }, { type: 'loadFailed' });
    expect(failed).toEqual({ status: 'failed' });
    expect(appReducer(failed, { type: 'reload' })).toEqual({ status: 'loading' });
  });

  it('ignores edits before lists are ready, and late storage results after', () => {
    const edit: AppAction = { type: 'toggleSymbol', id: 'a', symbol: 'Q' };
    expect(appReducer({ status: 'loading' }, edit)).toEqual({ status: 'loading' });
    expect(appReducer({ status: 'failed' }, edit)).toEqual({ status: 'failed' });
    expect(run({ type: 'loaded', saved: null })).toBe(ready);
    expect(run({ type: 'loadFailed' })).toBe(ready);
    expect(run({ type: 'reload' })).toBe(ready);
  });
});

describe('watchlists', () => {
  it('makes a new list active', () => {
    const next = savedAfter({ type: 'createList', id: 'c', name: 'C', symbols: ['X'] });
    expect(next.activeId).toBe('c');
    expect(next.lists).toHaveLength(3);
  });

  it('always keeps an active list', () => {
    expect(savedAfter({ type: 'deleteList', id: 'a' }).activeId).toBe('b');
    expect(savedAfter({ type: 'deleteList', id: 'b' }).activeId).toBe('a');
    expect(savedAfter({ type: 'deleteList', id: 'a' }, { type: 'deleteList', id: 'b' }).lists).toHaveLength(1);
    expect(savedAfter({ type: 'selectList', id: 'gone' }).activeId).toBe('a');
  });

  it('adds, removes and reorders symbols in one list', () => {
    const symbols = (...actions: AppAction[]) => savedAfter(...actions).lists[0].symbols;
    expect(symbols({ type: 'toggleSymbol', id: 'a', symbol: 'Q' })).toEqual(['X', 'Y', 'Z', 'Q']);
    expect(symbols({ type: 'toggleSymbol', id: 'a', symbol: 'Y' })).toEqual(['X', 'Z']);
    expect(symbols({ type: 'moveSymbol', id: 'a', symbol: 'Z', by: -1 })).toEqual(['X', 'Z', 'Y']);
    expect(symbols({ type: 'moveSymbol', id: 'a', symbol: 'X', by: -1 })).toEqual(['X', 'Y', 'Z']);
    expect(symbols({ type: 'moveSymbol', id: 'a', symbol: 'Z', by: 1 })).toEqual(['X', 'Y', 'Z']);
    expect(symbols({ type: 'moveSymbol', id: 'a', symbol: 'Q', by: 1 })).toEqual(['X', 'Y', 'Z']);
    expect(symbols({ type: 'moveSymbolTo', id: 'a', symbol: 'X', to: 2 })).toEqual(['Y', 'Z', 'X']);
    expect(symbols({ type: 'moveSymbolTo', id: 'a', symbol: 'Z', to: 0 })).toEqual(['Z', 'X', 'Y']);
    expect(symbols({ type: 'moveSymbolTo', id: 'a', symbol: 'Y', to: 1 })).toEqual(['X', 'Y', 'Z']);
    expect(symbols({ type: 'moveSymbolTo', id: 'a', symbol: 'Q', to: 0 })).toEqual(['X', 'Y', 'Z']);
  });

  it('refuses to delete the last list', () => {
    const only = { ...saved, lists: [saved.lists[0]], activeId: 'a' };
    const state = appReducer({ status: 'ready', saved: only }, { type: 'deleteList', id: 'a' });
    expect(state).toEqual({ status: 'ready', saved: only });
  });

  it('renames without touching the other list', () => {
    expect(savedAfter({ type: 'renameList', id: 'b', name: 'New' }).lists.map((list) => list.name)).toEqual(['A', 'New']);
  });
});

describe('market header', () => {
  it('adds, removes and reorders header symbols', () => {
    const header = (...actions: AppAction[]) => savedAfter(...actions).header;
    expect(header({ type: 'toggleHeader', symbol: 'AAPL' }).at(-1)).toBe('AAPL');
    expect(header({ type: 'toggleHeader', symbol: '^GSPC' })).not.toContain('^GSPC');
    expect(header({ type: 'moveHeaderTo', symbol: STARTER.header[0], to: 2 })[2]).toBe(STARTER.header[0]);
  });

  it('fills a missing header from the Yahoo default set', () => {
    const { lists, activeId, chart } = STARTER;
    const loaded = appReducer({ status: 'loading' }, { type: 'loaded', saved: { lists, activeId, chart } as Saved });
    expect(loaded).toEqual({ status: 'ready', saved: STARTER });
  });
});

describe('Jobs, GDP, PPI migration', () => {
  it('turns the old combined toggle on into Jobs, GDP and PPI on', () => {
    const previous = { ...STARTER, chart: { ...STARTER.chart, events: ['fomc', 'earnings', 'macro'] } };
    const loaded = appReducer({ status: 'loading' }, { type: 'loaded', saved: previous as Saved });
    expect(loaded.status === 'ready' && loaded.saved.chart.events).toEqual(['fomc', 'earnings', 'jobs', 'gdp', 'ppi']);
  });

  it('leaves Jobs, GDP and PPI off when the old combined toggle was off', () => {
    const previous = { ...STARTER, chart: { ...STARTER.chart, events: ['fomc', 'earnings'] } };
    const loaded = appReducer({ status: 'loading' }, { type: 'loaded', saved: previous as Saved });
    expect(loaded.status === 'ready' && loaded.saved.chart.events).toEqual(['fomc', 'earnings']);
  });

  it('falls back to the starter event toggles when saved events are not a list', () => {
    const previous = { ...STARTER, chart: { ...STARTER.chart, events: 'macro' } };
    const loaded = appReducer({ status: 'loading' }, { type: 'loaded', saved: previous as unknown as Saved });
    expect(loaded.status === 'ready' && loaded.saved.chart.events).toEqual(['fomc', 'earnings']);
  });
});

describe('ETH-BTC migration', () => {
  it('adds ETH-BTC once to an existing starter list', () => {
    const previous: Saved = {
      lists: [{ id: 'starter', name: 'Essentials', symbols: ['AAPL', 'ETH-USD'] }],
      activeId: 'starter',
      chart: STARTER.chart,
      header: STARTER.header,
    };
    expect(addEthBtcOnce(previous).lists[0].symbols).toEqual(['AAPL', 'ETH-USD', 'ETH-BTC']);
    const loaded = appReducer({ status: 'loading' }, { type: 'loaded', saved: previous });
    expect(loaded.status === 'ready' && loaded.saved.lists[0].symbols).toEqual(['AAPL', 'ETH-USD', 'ETH-BTC']);
    expect(loaded.status === 'ready' && loaded.saved.addedEthBtc).toBe(true);
  });

  it('leaves ETH-BTC off after the user removes it', () => {
    const removed: Saved = {
      lists: [{ id: 'starter', name: 'Essentials', symbols: ['AAPL', 'ETH-USD'] }],
      activeId: 'starter',
      chart: STARTER.chart,
      header: STARTER.header,
      addedEthBtc: true,
    };
    expect(addEthBtcOnce(removed)).toBe(removed);
    const loaded = appReducer({ status: 'loading' }, { type: 'loaded', saved: removed });
    expect(loaded.status === 'ready' && loaded.saved.lists[0].symbols).toEqual(['AAPL', 'ETH-USD']);
  });
});

it('remembers chart settings', () => {
  const { chart } = savedAfter(
    { type: 'setMode', mode: 'cap' },
    { type: 'setTimeframe', timeframe: '5Y' },
    { type: 'toggleM2' },
    { type: 'toggleEvents', category: 'cpi' },
    { type: 'toggleEvents', category: 'fomc' },
  );
  expect(chart).toEqual({ mode: 'cap', timeframe: '5Y', m2: true, events: ['earnings', 'cpi'] });
});
