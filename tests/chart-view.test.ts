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
