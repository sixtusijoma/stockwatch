import { decodePricingData, type PricingTick } from '../logic/pricing-data';
import { backoffMs, IDLE_STREAM, streamReducer, type StreamState } from '../logic/stream-state';

export const STREAM_URL = 'wss://streamer.finance.yahoo.com/?version=2';
const HEARTBEAT_MS = 15_000;

type Handlers = {
  onTick: (tick: PricingTick) => void;
  onState?: (state: StreamState) => void;
};

/** One Yahoo websocket, resubscribed as the visible symbols change. */
export class PriceStream {
  private state: StreamState = IDLE_STREAM;
  private socket: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly handlers: Handlers) {}

  get snapshot() {
    return this.state;
  }

  start(symbols: string[]) {
    this.dispatch({ type: 'start', symbols });
    if (this.state.status === 'connecting') this.connect();
    else if (this.state.status === 'live') this.sendSubscribe();
  }

  subscribe(symbols: string[]) {
    const previous = this.state.symbols;
    this.dispatch({ type: 'subscribe', symbols });
    if (this.state.status !== 'live' || !this.socket) return;
    const gone = previous.filter((symbol) => !symbols.includes(symbol));
    if (gone.length > 0) this.socket.send(JSON.stringify({ unsubscribe: gone }));
    this.sendSubscribe();
  }

  background() {
    this.dispatch({ type: 'background' });
    this.disconnect();
  }

  foreground() {
    this.dispatch({ type: 'foreground' });
    if (this.state.status === 'connecting') this.connect();
  }

  stop() {
    this.dispatch({ type: 'stop' });
    this.disconnect();
  }

  private dispatch(action: Parameters<typeof streamReducer>[1]) {
    this.state = streamReducer(this.state, action);
    this.handlers.onState?.(this.state);
  }

  private connect() {
    this.disconnect(false);
    try {
      const socket = new WebSocket(STREAM_URL);
      this.socket = socket;
      socket.onopen = () => {
        this.dispatch({ type: 'opened' });
        this.sendSubscribe();
        this.beat = setInterval(() => this.sendSubscribe(), HEARTBEAT_MS);
      };
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as { message?: string };
          const tick = payload.message ? decodePricingData(payload.message) : null;
          if (tick) this.handlers.onTick(tick);
        } catch {
          // Ignore a frame that is not a pricing tick.
        }
      };
      socket.onerror = () => this.drop();
      socket.onclose = () => this.drop();
    } catch {
      this.drop();
    }
  }

  private drop() {
    if (this.state.status === 'stopped' || this.state.status === 'idle' || this.state.status === 'backoff') return;
    this.dispatch({ type: this.state.status === 'live' ? 'closed' : 'failed' });
    this.disconnect(false);
    const next = this.state;
    if (next.status !== 'backoff') return;
    this.retry = setTimeout(() => {
      this.dispatch({ type: 'retry' });
      if (this.state.status === 'connecting') this.connect();
    }, backoffMs(next.attempt));
  }

  private sendSubscribe() {
    if (this.socket?.readyState === WebSocket.OPEN && this.state.symbols.length > 0) {
      this.socket.send(JSON.stringify({ subscribe: this.state.symbols }));
    }
  }

  private disconnect(clearRetry = true) {
    if (clearRetry && this.retry) clearTimeout(this.retry);
    if (this.beat) clearInterval(this.beat);
    this.retry = clearRetry ? null : this.retry;
    this.beat = null;
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onerror = null;
      this.socket.onclose = null;
      this.socket.close();
      this.socket = null;
    }
  }
}
