import { describe, expect, it } from 'vitest';
import { applyTick, extendedHoursOf, tradesExtendedHours } from '../src/logic/extended-hours';
import type { Quote } from '../src/logic/types';

const apple: Quote = {
  symbol: 'AAPL',
  name: 'Apple Inc.',
  kind: 'stock',
  exchange: 'NasdaqGS',
  price: 270,
  change: 1,
  changePct: 0.37,
  at: 1,
  isOpen: false,
  marketState: 'PRE',
  preMarket: { price: 271.5, change: 1.5, changePct: 0.56, at: 2 },
  postMarket: { price: 269.2, change: -0.8, changePct: -0.3, at: 3 },
  overnightMarket: { price: 270.4, change: 0.4, changePct: 0.15, at: 4 },
};

describe('extendedHoursOf', () => {
  it('shows the live session print for a stock', () => {
    expect(extendedHoursOf(apple)?.session).toBe('pre');
    expect(extendedHoursOf({ ...apple, marketState: 'POST' })?.price).toBe(269.2);
    expect(extendedHoursOf({ ...apple, marketState: 'OVERNIGHT' })?.session).toBe('overnight');
    expect(extendedHoursOf({ ...apple, marketState: 'PREPRE' })?.session).toBe('overnight');
  });

  it('keeps the last after-hours print on the detail screen after the close, and hides it on a row', () => {
    const closed = { ...apple, marketState: 'CLOSED' };
    expect(extendedHoursOf(closed)?.session).toBe('post');
    expect(extendedHoursOf(closed, { activeOnly: true })).toBeNull();
  });

  it('does not invent a session for crypto or futures', () => {
    expect(tradesExtendedHours('crypto')).toBe(false);
    expect(extendedHoursOf({ ...apple, kind: 'crypto', marketState: 'PRE' })).toBeNull();
    expect(extendedHoursOf({ ...apple, kind: 'commodity', marketState: 'OVERNIGHT' })).toBeNull();
  });
});

describe('applyTick', () => {
  it('updates the regular price during the session', () => {
    const next = applyTick({ ...apple, marketState: 'REGULAR', isOpen: true }, { price: 272, time: 9, marketHours: 1 });
    expect(next.price).toBe(272);
    expect(next.change).toBeCloseTo(3);
  });

  it('moves market cap with a regular tick when shares outstanding are known', () => {
    const next = applyTick(
      { ...apple, marketState: 'REGULAR', isOpen: true, sharesOutstanding: 10, marketCap: 2700 },
      { price: 272, time: 9, marketHours: 1 },
    );
    expect(next.marketCap).toBe(2720);
  });

  it('writes a pre-market tick onto the extended print without moving the regular close', () => {
    const next = applyTick(apple, { price: 272.1, time: 9, marketHours: 0 });
    expect(next.price).toBe(270);
    expect(next.preMarket?.price).toBe(272.1);
    expect(next.marketState).toBe('PRE');
  });
});
