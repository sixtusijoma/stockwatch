import { describe, expect, it } from 'vitest';
import { datePointsByClose, endAtLastTrade, quoteFromHit, withMarketCap } from '../src/data/yahoo';
import type { SearchHit } from '../src/logic/search';
import type { Quote } from '../src/logic/types';
import { periodLabel, pointLabel } from '../src/logic/period';
import { asLoadable } from '../src/logic/types';
import { rowView, type WatchRow } from '../src/logic/watch-row';

const at = (iso: string, v = 1) => ({ t: Date.parse(iso), v });
const days = (points: { t: number }[]) => points.map(({ t }) => new Date(t).toISOString().slice(0, 10));

describe('datePointsByClose', () => {
  it('moves monthly bars to the end of their month and keeps one point for the current month', () => {
    const bars = [at('2026-10-01T04:00Z'), at('2026-11-01T04:00Z'), at('2026-12-01T05:00Z'), at('2026-12-24T18:00Z')];
    expect(days(datePointsByClose(bars, '1mo'))).toEqual(['2026-10-31', '2026-11-30', '2026-12-24']);
  });

  it('moves quarterly bars by three months and leaves daily bars alone', () => {
    const bars = [at('2026-06-01T04:00Z'), at('2026-09-01T04:00Z'), at('2026-12-24T18:00Z')];
    expect(days(datePointsByClose(bars, '3mo'))).toEqual(['2026-08-31', '2026-11-30', '2026-12-24']);
    expect(datePointsByClose(bars, '1d')).toBe(bars);
  });
});

describe('endAtLastTrade', () => {
  const trade = { at: Date.parse('2026-12-24T18:00Z'), price: 9 };
  const bar = at('2026-12-24T14:30Z');

  it('adds a point to intraday charts and corrects the last bar of daily ones', () => {
    expect(endAtLastTrade([bar], trade, '1D')).toEqual([bar, { t: trade.at, v: 9 }]);
    expect(endAtLastTrade([bar], trade, '1Y')).toEqual([{ t: trade.at, v: 9 }]);
  });

  it('draws the trade alone when there are no bars yet', () => {
    expect(endAtLastTrade([], trade, '1D')).toEqual([{ t: trade.at, v: 9 }]);
  });
});

describe('labels', () => {
  const now = Date.parse('2026-12-26T15:00Z');

  it('says "Today" only for a session that traded today', () => {
    expect(periodLabel('1D', { kind: 'stock', at: now }, now)).toBe('Today');
    expect(periodLabel('1D', { kind: 'stock', at: Date.parse('2026-12-24T18:00Z') }, now)).toBe('On Dec 24, 2026');
    expect(periodLabel('1D', { kind: 'crypto', at: now }, now)).toBe('Past 24 hours');
    expect(periodLabel('YTD', { kind: 'stock', at: now }, now)).toBe('Year to date');
  });

  it('dates daily bars by trading day in every time zone', () => {
    expect(pointLabel('1Y', Date.parse('2026-12-24T14:30Z'))).toBe('Dec 24, 2026');
    expect(pointLabel('ALL', Date.parse('2026-11-30T00:00Z'))).toBe('Nov 2026');
    expect(pointLabel('1D', Date.parse('2026-12-24T18:00Z'))).toMatch(/PM|AM/);
    expect(pointLabel('1W', Date.parse('2026-12-24T18:00Z'))).toMatch(/Dec 24/);
    expect(pointLabel('3M', Date.parse('2026-12-24T18:00Z'))).toBe('Dec 24, 2026');
  });

  it('names the other chart spans', () => {
    const quote = { kind: 'stock' as const, at: now };
    expect(periodLabel('1W', quote, now)).toBe('Past week');
    expect(periodLabel('1M', quote, now)).toBe('Past month');
    expect(periodLabel('3M', quote, now)).toBe('Past 3 months');
    expect(periodLabel('1Y', quote, now)).toBe('Past year');
    expect(periodLabel('5Y', quote, now)).toBe('Past 5 years');
    expect(periodLabel('ALL', quote, now)).toBe('All time');
  });
});

describe('withMarketCap', () => {
  const quote: Quote = {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    kind: 'stock',
    exchange: 'NasdaqGS',
    price: 100,
    change: 1,
    changePct: 1,
    at: 1,
    isOpen: true,
  };

  it('prefers Yahoo’s market cap and derives shares from it', () => {
    expect(withMarketCap(quote, { symbol: 'AAPL', marketCap: 5_000, sharesOutstanding: 40 })).toMatchObject({
      marketCap: 5_000,
      sharesOutstanding: 50,
    });
  });

  it('builds a cap from shares when Yahoo omits the figure, as funds often do', () => {
    expect(withMarketCap({ ...quote, symbol: 'SPY', kind: 'etf' }, { symbol: 'SPY', sharesOutstanding: 20 })).toMatchObject({
      marketCap: 2_000,
      sharesOutstanding: 20,
    });
  });

  it('leaves indexes and quotes with no cap or shares unchanged', () => {
    expect(withMarketCap({ ...quote, kind: 'index' }, { symbol: '^GSPC' })).toEqual({ ...quote, kind: 'index' });
    expect(withMarketCap(quote, undefined)).toBe(quote);
  });

  it('does not treat a BTC ratio cap as a dollar market cap', () => {
    const pair = { ...quote, symbol: 'ETH-BTC', name: 'Ethereum BTC', kind: 'crypto' as const, currency: 'BTC', price: 0.031986 };
    expect(withMarketCap(pair, { symbol: 'ETH-BTC', marketCap: 3_911_450 })).toEqual(pair);
  });
});

describe('quoteFromHit', () => {
  const amazon: SearchHit = { symbol: 'AMZN', name: 'Amazon.com, Inc.', kind: 'stock', exchange: 'NasdaqGS' };
  const ether: SearchHit = { symbol: 'ETH-BTC', name: 'Ethereum BTC', kind: 'crypto', exchange: 'Crypto' };

  it('reads price and change from a Yahoo quote row', () => {
    expect(
      quoteFromHit(amazon, {
        symbol: 'AMZN',
        currency: 'USD',
        regularMarketPrice: 227.03,
        regularMarketChange: 1.5,
        regularMarketChangePercent: 0.665,
        regularMarketTime: 1_798_308_431,
      }),
    ).toMatchObject({ symbol: 'AMZN', kind: 'stock', price: 227.03, change: 1.5, changePct: 0.665, currency: 'USD' });
  });

  it('keeps a BTC pair’s currency so the search row can format six decimals', () => {
    expect(
      quoteFromHit(ether, {
        symbol: 'ETH-BTC',
        currency: 'BTC',
        regularMarketPrice: 0.031986,
        regularMarketChangePercent: -0.42,
      }),
    ).toMatchObject({ symbol: 'ETH-BTC', price: 0.031986, changePct: -0.42, currency: 'BTC' });
  });

  it('leaves the price slot empty when Yahoo has no usable quote', () => {
    expect(quoteFromHit(amazon, undefined)).toBeUndefined();
    expect(quoteFromHit(amazon, { symbol: 'AMZN' })).toBeUndefined();
    expect(quoteFromHit(amazon, { symbol: 'AMZN', regularMarketPrice: 0 })).toBeUndefined();
    expect(quoteFromHit(amazon, { symbol: 'AMZN', regularMarketPrice: Number.NaN })).toBeUndefined();
  });
});

it('keeps the last download when a refresh fails', () => {
  expect(asLoadable({ status: 'success', data: 1 })).toEqual({ status: 'success', data: 1 });
  expect(asLoadable({ status: 'error', data: 1 })).toEqual({ status: 'error', data: 1 });
  expect(asLoadable({ status: 'error', data: undefined })).toEqual({ status: 'error' });
  expect(asLoadable({ status: 'pending', data: undefined })).toEqual({ status: 'pending' });
});

it('tells a row that is still loading from one Yahoo does not have', () => {
  const row = {} as WatchRow;
  expect(rowView('A', { data: undefined, isPlaceholderData: false })).toEqual({ kind: 'waiting' });
  expect(rowView('A', { data: { B: row }, isPlaceholderData: true })).toEqual({ kind: 'waiting' });
  expect(rowView('A', { data: { B: row }, isPlaceholderData: false })).toEqual({ kind: 'missing' });
  expect(rowView('A', { data: { A: row }, isPlaceholderData: true })).toEqual({ kind: 'ready', row });
});
