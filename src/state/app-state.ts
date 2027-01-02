import { MARKET_HEADER_SYMBOLS } from '../logic/assets';
import type { ChartMode } from '../logic/chart-view';
import { EVENT_CATEGORIES, type EventCategory } from '../logic/markers';
import type { Timeframe } from '../logic/types';

export type Watchlist = { id: string; name: string; symbols: string[] };

export type ChartPrefs = {
  mode: ChartMode;
  timeframe: Timeframe;
  m2: boolean;
  events: EventCategory[];
};

/** Everything kept on the device. There is always at least one list, and `activeId` names one of them. */
export type Saved = { lists: Watchlist[]; activeId: string; chart: ChartPrefs; header: string[]; addedEthBtc?: boolean };

/**
 * Nothing can be edited until storage has been read. A failed read is its own state so that the
 * starter list never overwrites lists that exist but could not be loaded.
 */
export type AppState = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; saved: Saved };

export type SavedAction =
  | { type: 'createList'; id: string; name: string; symbols: string[] }
  | { type: 'renameList'; id: string; name: string }
  | { type: 'deleteList'; id: string }
  | { type: 'selectList'; id: string }
  | { type: 'toggleSymbol'; id: string; symbol: string }
  | { type: 'moveSymbol'; id: string; symbol: string; by: 1 | -1 }
  | { type: 'moveSymbolTo'; id: string; symbol: string; to: number }
  | { type: 'toggleHeader'; symbol: string }
  | { type: 'moveHeaderTo'; symbol: string; to: number }
  | { type: 'setMode'; mode: ChartMode }
  | { type: 'setTimeframe'; timeframe: Timeframe }
  | { type: 'toggleM2' }
  | { type: 'toggleEvents'; category: EventCategory };

export type AppAction =
  | { type: 'loaded'; saved: Saved | null }
  | { type: 'loadFailed' }
  | { type: 'reload' }
  | SavedAction;

export const STARTER: Saved = {
  lists: [
    {
      id: 'starter',
      name: 'Essentials',
      symbols: ['AAPL', 'NVDA', 'MSFT', 'AMZN', 'SPY', 'QQQ', 'BTC-USD', 'ETH-USD', 'ETH-BTC', 'GC=F', 'CL=F'],
    },
  ],
  activeId: 'starter',
  chart: { mode: 'price', timeframe: '1D', m2: false, events: ['fomc', 'earnings'] },
  header: [...MARKET_HEADER_SYMBOLS],
  addedEthBtc: true,
};

/** Adds ETH-BTC once to an existing install. Later removals stay removed. */
export function addEthBtcOnce(saved: Saved): Saved {
  if (saved.addedEthBtc) return saved;
  const target = saved.lists.find((list) => list.id === 'starter') ?? saved.lists.find((list) => list.id === saved.activeId);
  return {
    ...saved,
    addedEthBtc: true,
    lists: saved.lists.map((list) =>
      list.id === target?.id && !list.symbols.includes('ETH-BTC') ? { ...list, symbols: [...list.symbols, 'ETH-BTC'] } : list,
    ),
  };
}

const EVENT_SET = new Set<string>(EVENT_CATEGORIES);

/** The old combined Jobs, GDP, PPI toggle was stored as `macro`. Unknown keys are dropped. */
function migrateEvents(events: unknown): EventCategory[] {
  if (!Array.isArray(events)) return [...STARTER.chart.events];
  const migrated = events.flatMap((category) => {
    if (category === 'macro') return ['jobs', 'gdp', 'ppi'] as const;
    return typeof category === 'string' && EVENT_SET.has(category) ? [category as EventCategory] : [];
  });
  return [...new Set(migrated)];
}

function hydrate(saved: Saved | null): Saved {
  if (!saved) return STARTER;
  return addEthBtcOnce({
    ...STARTER,
    ...saved,
    header: saved.header ?? STARTER.header,
    chart: {
      ...STARTER.chart,
      ...saved.chart,
      events: migrateEvents(saved.chart?.events ?? STARTER.chart.events),
    },
    addedEthBtc: saved.addedEthBtc,
  });
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'loaded':
      return state.status === 'loading' ? { status: 'ready', saved: hydrate(action.saved) } : state;
    case 'loadFailed':
      return state.status === 'loading' ? { status: 'failed' } : state;
    case 'reload':
      return state.status === 'failed' ? { status: 'loading' } : state;
    default:
      return state.status === 'ready' ? { status: 'ready', saved: savedReducer(state.saved, action) } : state;
  }
}

function savedReducer(saved: Saved, action: SavedAction): Saved {
  const updateList = (id: string, update: (list: Watchlist) => Watchlist): Saved => ({
    ...saved,
    lists: saved.lists.map((list) => (list.id === id ? update(list) : list)),
  });
  const updateChart = (chart: Partial<ChartPrefs>): Saved => ({ ...saved, chart: { ...saved.chart, ...chart } });

  switch (action.type) {
    case 'createList': {
      const { id, name, symbols } = action;
      return { ...saved, lists: [...saved.lists, { id, name, symbols }], activeId: id };
    }
    case 'renameList':
      return updateList(action.id, (list) => ({ ...list, name: action.name }));
    case 'deleteList': {
      const lists = saved.lists.filter((list) => list.id !== action.id);
      if (lists.length === 0) return saved;
      return { ...saved, lists, activeId: saved.activeId === action.id ? lists[0].id : saved.activeId };
    }
    case 'selectList':
      return saved.lists.some((list) => list.id === action.id) ? { ...saved, activeId: action.id } : saved;
    case 'toggleSymbol':
      return updateList(action.id, (list) => ({ ...list, symbols: toggle(list.symbols, action.symbol) }));
    case 'moveSymbol':
      return updateList(action.id, (list) => ({ ...list, symbols: move(list.symbols, action.symbol, action.by) }));
    case 'moveSymbolTo':
      return updateList(action.id, (list) => ({ ...list, symbols: moveTo(list.symbols, action.symbol, action.to) }));
    case 'toggleHeader':
      return { ...saved, header: toggle(saved.header, action.symbol) };
    case 'moveHeaderTo':
      return { ...saved, header: moveTo(saved.header, action.symbol, action.to) };
    case 'setMode':
      return updateChart({ mode: action.mode });
    case 'setTimeframe':
      return updateChart({ timeframe: action.timeframe });
    case 'toggleM2':
      return updateChart({ m2: !saved.chart.m2 });
    case 'toggleEvents':
      return updateChart({ events: toggle(saved.chart.events, action.category) });
  }
}

const toggle = <T>(items: T[], item: T) =>
  items.includes(item) ? items.filter((other) => other !== item) : [...items, item];

function move(symbols: string[], symbol: string, by: 1 | -1): string[] {
  const from = symbols.indexOf(symbol);
  const to = from + by;
  if (from === -1 || to < 0 || to >= symbols.length) return symbols;
  return symbols.with(from, symbols[to]).with(to, symbol);
}

function moveTo(symbols: string[], symbol: string, to: number): string[] {
  const from = symbols.indexOf(symbol);
  if (from === -1 || to < 0 || to >= symbols.length || from === to) return symbols;
  const next = symbols.filter((entry) => entry !== symbol);
  next.splice(to, 0, symbol);
  return next;
}
