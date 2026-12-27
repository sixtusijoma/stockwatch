import { describe, expect, it } from 'vitest';
import { chartView } from '../src/logic/chart-view';
import type { TrailingEps } from '../src/logic/pe';

const day = (date: string) => Date.parse(date);
const price = {
  status: 'success' as const,
  data: { points: [{ t: day('2026-01-10'), v: 90 }, { t: day('2026-02-10'), v: 100 }, { t: day('2026-03-10'), v: 120 }], baseline: 95 },
};
const trailing = (...entries: [string, number][]) => ({
  status: 'success' as const,
  data: entries.map(([from, value]): TrailingEps => ({ from, quarterEnd: from, value })),
});
const pending = { status: 'pending' as const };
const error = { status: 'error' as const };

describe('price mode', () => {
  it('never waits for earnings', () => {
    expect(chartView('price', 'stock', price, pending)).toMatchObject({ kind: 'ready', mode: 'price', baseline: 95 });
    expect(chartView('price', 'stock', price, error).kind).toBe('ready');
  });

  it('follows the download', () => {
    expect(chartView('price', 'stock', pending, pending)).toEqual({ kind: 'loading' });
    expect(chartView('price', 'stock', error, pending)).toEqual({ kind: 'failed', download: 'price' });
  });

  it('keeps the last chart when a refresh fails, and marks it stale', () => {
    const stale = { status: 'error' as const, data: price.data };
    expect(chartView('price', 'stock', stale, pending)).toMatchObject({
      kind: 'ready',
      mode: 'price',
      baseline: 95,
      stale: true,
      retry: 'price',
    });
  });

  it('does not treat a first load failure as a stale chart', () => {
    expect(chartView('price', 'stock', error, pending)).toEqual({ kind: 'failed', download: 'price' });
    expect(chartView('price', 'stock', { status: 'pending', data: price.data }, pending)).toMatchObject({
      kind: 'ready',
      stale: false,
    });
  });
});

describe('P/E mode', () => {
  it.each(['crypto', 'commodity', 'etf', 'index', 'currency'] as const)('is unavailable for %s at once', (kind) => {
    expect(chartView('pe', kind, pending, pending).kind).toBe('unavailable');
  });

  it('needs both price and earnings', () => {
    expect(chartView('pe', 'stock', price, pending)).toEqual({ kind: 'loading' });
    expect(chartView('pe', 'stock', price, error)).toEqual({ kind: 'failed', download: 'earnings' });
    expect(chartView('pe', 'stock', pending, trailing(['2026-01-01', 5]))).toEqual({ kind: 'loading' });
  });

  it('starts where earnings history starts and measures change from there', () => {
    const view = chartView('pe', 'stock', price, trailing(['2026-02-01', 5]));
    expect(view).toMatchObject({ kind: 'ready', baseline: 20 });
    expect(view.kind === 'ready' && view.points.map(({ v }) => v)).toEqual([20, 24]);
  });

  it('tells missing filings apart from losses', () => {
    const missing = chartView('pe', 'stock', price, trailing());
    const losses = chartView('pe', 'stock', price, trailing(['2026-01-01', -2]));
    expect(missing).toMatchObject({ kind: 'unavailable', title: 'P/E isn’t available' });
    expect(losses).toMatchObject({ kind: 'unavailable', title: 'No P/E in this period' });
  });

  it('keeps the last P/E chart when earnings or prices fail to refresh', () => {
    const ready = trailing(['2026-02-01', 5]);
    expect(chartView('pe', 'stock', price, { status: 'error', data: ready.data })).toMatchObject({
      kind: 'ready',
      mode: 'pe',
      stale: true,
      retry: 'earnings',
    });
    expect(chartView('pe', 'stock', { status: 'error', data: price.data }, ready)).toMatchObject({
      kind: 'ready',
      stale: true,
      retry: 'price',
    });
    expect(chartView('pe', 'stock', price, error)).toEqual({ kind: 'failed', download: 'earnings' });
    expect(chartView('pe', 'stock', { status: 'error', data: price.data }, { status: 'error', data: ready.data })).toMatchObject({
      retry: 'price',
    });
  });
});

describe('market cap mode', () => {
  const cap = (
    marketCap: number | undefined,
    shares: { status: 'success'; data: { from: string; value: number }[] } | { status: 'pending' } | { status: 'error' } = {
      status: 'success',
      data: [],
    },
    intraday = false,
  ) => ({ shares, marketCap, price: 120, intraday });

  it.each(['commodity', 'index', 'currency'] as const)('is unavailable for %s at once', (kind) => {
    expect(chartView('cap', kind, pending, pending).kind).toBe('unavailable');
  });

  it('is unavailable for a BTC ratio, whose Yahoo cap is not in dollars', () => {
    expect(chartView('cap', 'crypto', pending, pending, { ...cap(3_911_450), btcQuoted: true })).toMatchObject({
      kind: 'unavailable',
      title: 'No market cap for this pair',
    });
  });

  it('draws an intraday chart from the current cap without waiting for filings', () => {
    const view = chartView('cap', 'stock', price, pending, cap(1200, { status: 'pending' }, true));
    expect(view).toMatchObject({ kind: 'ready', mode: 'cap', baseline: 950 });
    expect(view.kind === 'ready' && view.points.map(({ v }) => v)).toEqual([900, 1000, 1200]);
  });

  it('uses filed shares on a longer chart and pins the last point to the current cap', () => {
    const view = chartView(
      'cap',
      'stock',
      price,
      pending,
      cap(1300, { status: 'success', data: [{ from: '2026-02-01', value: 10 }] }),
    );
    expect(view.kind === 'ready' && view.points.map(({ v }) => v)).toEqual([1000, 1300]);
    expect(view).toMatchObject({ baseline: 1000 });
  });

  it('falls back to implied shares when filings are missing', () => {
    const view = chartView('cap', 'stock', price, pending, cap(1200));
    expect(view.kind === 'ready' && view.points.at(-1)?.v).toBe(1200);
  });

  it('waits for share history, and fails cleanly when there is no cap at all', () => {
    expect(chartView('cap', 'stock', price, pending, cap(undefined, { status: 'pending' }))).toEqual({ kind: 'loading' });
    expect(chartView('cap', 'stock', price, pending, cap(undefined, { status: 'error' }))).toEqual({
      kind: 'failed',
      download: 'shares',
    });
    expect(chartView('cap', 'etf', price, pending, cap(undefined, { status: 'pending' }, true))).toMatchObject({
      kind: 'unavailable',
      title: 'Market cap isn’t available',
    });
  });

  it('falls back to the current cap when share history fails to refresh', () => {
    expect(chartView('cap', 'stock', price, pending, cap(1200, { status: 'error' }))).toMatchObject({
      kind: 'ready',
      stale: true,
      retry: 'shares',
    });
  });
});
