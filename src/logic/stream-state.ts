/** Connection state of the Yahoo price stream. Invalid moves leave the state unchanged. */

export type StreamStatus = 'idle' | 'connecting' | 'live' | 'backoff' | 'stopped';

export type StreamState = {
  status: StreamStatus;
  attempt: number;
  symbols: string[];
};

export type StreamAction =
  | { type: 'start'; symbols: string[] }
  | { type: 'opened' }
  | { type: 'failed' }
  | { type: 'closed' }
  | { type: 'retry' }
  | { type: 'subscribe'; symbols: string[] }
  | { type: 'background' }
  | { type: 'foreground' }
  | { type: 'stop' };

export const IDLE_STREAM: StreamState = { status: 'idle', attempt: 0, symbols: [] };

export const backoffMs = (attempt: number) => Math.min(30_000, 1000 * 2 ** Math.max(0, attempt));

const same = (a: string[], b: string[]) => a.length === b.length && a.every((symbol, i) => symbol === b[i]);

export function streamReducer(state: StreamState, action: StreamAction): StreamState {
  switch (action.type) {
    case 'start':
      if (state.status === 'stopped' || state.status === 'live' || state.status === 'connecting') {
        return same(state.symbols, action.symbols) ? state : { ...state, symbols: action.symbols };
      }
      return { status: 'connecting', attempt: 0, symbols: action.symbols };
    case 'opened':
      return state.status === 'connecting' ? { ...state, status: 'live', attempt: 0 } : state;
    case 'failed':
    case 'closed':
      if (state.status === 'stopped' || state.status === 'idle') return state;
      return { ...state, status: 'backoff', attempt: state.status === 'live' ? 0 : state.attempt + 1 };
    case 'retry':
      return state.status === 'backoff' ? { ...state, status: 'connecting' } : state;
    case 'subscribe':
      return same(state.symbols, action.symbols) ? state : { ...state, symbols: action.symbols };
    case 'background':
      return state.status === 'idle' ? state : { ...state, status: 'stopped' };
    case 'foreground':
      return state.status === 'stopped' ? { ...state, status: 'connecting', attempt: 0 } : state;
    case 'stop':
      return IDLE_STREAM;
  }
}
