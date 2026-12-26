import { describe, expect, it } from 'vitest';
import { backoffMs, IDLE_STREAM, streamReducer, type StreamState } from '../src/logic/stream-state';

const connecting: StreamState = { status: 'connecting', attempt: 0, symbols: ['AAPL'] };
const live: StreamState = { status: 'live', attempt: 0, symbols: ['AAPL'] };

describe('streamReducer', () => {
  it('connects, goes live, and backs off after a drop', () => {
    expect(streamReducer(IDLE_STREAM, { type: 'start', symbols: ['AAPL'] })).toEqual(connecting);
    expect(streamReducer(connecting, { type: 'opened' })).toEqual(live);
    expect(streamReducer(live, { type: 'closed' })).toEqual({ status: 'backoff', attempt: 0, symbols: ['AAPL'] });
    expect(streamReducer({ status: 'backoff', attempt: 0, symbols: ['AAPL'] }, { type: 'retry' })).toEqual(connecting);
  });

  it('stops in the background and reconnects in the foreground', () => {
    expect(streamReducer(live, { type: 'background' }).status).toBe('stopped');
    expect(streamReducer({ ...live, status: 'stopped' }, { type: 'foreground' })).toEqual(connecting);
  });

  it('ignores moves that do not belong in the current state', () => {
    expect(streamReducer(IDLE_STREAM, { type: 'opened' })).toBe(IDLE_STREAM);
    expect(streamReducer(live, { type: 'retry' })).toBe(live);
    expect(streamReducer(connecting, { type: 'foreground' })).toBe(connecting);
    expect(streamReducer(IDLE_STREAM, { type: 'closed' })).toBe(IDLE_STREAM);
  });

  it('replaces the subscribed symbols and resets on stop', () => {
    expect(streamReducer(live, { type: 'subscribe', symbols: ['AAPL', 'NVDA'] }).symbols).toEqual(['AAPL', 'NVDA']);
    expect(streamReducer(live, { type: 'stop' })).toEqual(IDLE_STREAM);
    expect(streamReducer({ status: 'backoff', attempt: 1, symbols: ['AAPL'] }, { type: 'start', symbols: ['NVDA'] })).toEqual({
      status: 'connecting',
      attempt: 0,
      symbols: ['NVDA'],
    });
  });

  it('doubles the wait up to 30 seconds', () => {
    expect(backoffMs(0)).toBe(1000);
    expect(backoffMs(1)).toBe(2000);
    expect(backoffMs(8)).toBe(30_000);
  });
});
