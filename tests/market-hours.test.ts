import { describe, expect, it } from 'vitest';
import { statusFromClock, usMarketStatus, type SessionHours } from '../src/logic/market-hours';

const session: SessionHours = {
  pre: { start: Date.parse('2026-12-24T09:00:00Z'), end: Date.parse('2026-12-24T14:30:00Z') },
  regular: { start: Date.parse('2026-12-24T14:30:00Z'), end: Date.parse('2026-12-24T21:00:00Z') },
  post: { start: Date.parse('2026-12-24T21:00:00Z'), end: Date.parse('2026-12-25T01:00:00Z') },
};

describe('usMarketStatus', () => {
  it('follows Yahoo session windows when they are known', () => {
    expect(usMarketStatus(Date.parse('2026-12-24T12:00:00Z'), session)).toBe('PRE-MARKET');
    expect(usMarketStatus(Date.parse('2026-12-24T15:00:00Z'), session)).toBe('U.S. MARKETS OPEN');
    expect(usMarketStatus(Date.parse('2026-12-24T22:00:00Z'), session)).toBe('AFTER-HOURS');
    expect(usMarketStatus(Date.parse('2026-12-26T16:56:00Z'), session)).toBe('U.S. MARKETS CLOSED');
    expect(usMarketStatus(Date.parse('2026-12-25T02:00:00Z'), session)).toBe('OVERNIGHT');
  });

  it('falls back to the New York clock', () => {
    expect(statusFromClock(Date.parse('2026-12-26T16:56:00Z'))).toBe('U.S. MARKETS CLOSED');
    expect(statusFromClock(Date.parse('2026-12-24T12:00:00Z'))).toBe('PRE-MARKET');
    expect(statusFromClock(Date.parse('2026-12-24T15:00:00Z'))).toBe('U.S. MARKETS OPEN');
    expect(statusFromClock(Date.parse('2026-12-24T22:00:00Z'))).toBe('AFTER-HOURS');
    expect(statusFromClock(Date.parse('2026-12-25T02:00:00Z'))).toBe('OVERNIGHT');
    expect(statusFromClock(Date.parse('2026-12-26T02:00:00Z'))).toBe('U.S. MARKETS CLOSED');
    expect(statusFromClock(Date.parse('2026-12-28T02:00:00Z'))).toBe('OVERNIGHT');
    expect(usMarketStatus(Date.parse('2026-12-24T15:00:00Z'))).toBe('U.S. MARKETS OPEN');
  });
});
