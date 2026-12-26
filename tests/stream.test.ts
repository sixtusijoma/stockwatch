import { afterEach, describe, expect, it, vi } from 'vitest';
import { PriceStream } from '../src/data/stream';
import { encodePricingData } from '../src/logic/pricing-data';

class FakeSocket {
  static instances: FakeSocket[] = [];
  static OPEN = 1;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  sent: string[] = [];

  constructor() {
    FakeSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = 1;
      this.onopen?.();
    });
  }

  send(payload: string) {
    this.sent.push(payload);
  }

  close() {
    this.readyState = 3;
    this.onclose?.();
  }
}

afterEach(() => {
  FakeSocket.instances = [];
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('PriceStream', () => {
  it('subscribes, delivers a tick, and reconnects after a drop', async () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.useFakeTimers();
    const ticks: string[] = [];
    const stream = new PriceStream({ onTick: (tick) => ticks.push(tick.symbol) });
    stream.start(['AAPL']);
    await vi.runAllTicks();
    expect(FakeSocket.instances[0].sent[0]).toContain('AAPL');

    FakeSocket.instances[0].onmessage?.({
      data: JSON.stringify({ message: encodePricingData({ symbol: 'AAPL', price: 10, time: 1 }) }),
    });
    expect(ticks).toEqual(['AAPL']);

    FakeSocket.instances[0].close();
    expect(stream.snapshot.status).toBe('backoff');
    await vi.advanceTimersByTimeAsync(1000);
    await vi.runAllTicks();
    expect(FakeSocket.instances.length).toBe(2);
    stream.stop();
  });

  it('disconnects in the background and reconnects in the foreground', async () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const stream = new PriceStream({ onTick: () => undefined });
    stream.start(['NVDA']);
    await Promise.resolve();
    stream.background();
    expect(stream.snapshot.status).toBe('stopped');
    stream.foreground();
    await Promise.resolve();
    expect(stream.snapshot.status).toBe('live');
    stream.subscribe(['AAPL']);
    expect(FakeSocket.instances.at(-1)?.sent.some((payload) => payload.includes('unsubscribe'))).toBe(true);
    stream.stop();
  });
});
