import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchForwardPe, readForwardPe, readStockAnalysisForwardPe } from '../src/data/forward-pe';

const summary = (forwardPE: { raw?: number }) => ({
  quoteSummary: { result: [{ defaultKeyStatistics: { forwardPE } }], error: null },
});

describe('readForwardPe', () => {
  it('reads Yahoo’s current forward P/E', () => {
    expect(readForwardPe(summary({ raw: 32.69384 }))).toBe(32.69384);
  });

  it('treats a missing, zero or negative estimate as unavailable', () => {
    expect(readForwardPe(summary({}))).toBeNull();
    expect(readForwardPe(summary({ raw: 0 }))).toBeNull();
    expect(readForwardPe(summary({ raw: -4 }))).toBeNull();
    expect(readForwardPe({ quoteSummary: { result: null, error: { code: 'Not Found' } } })).toBeNull();
  });
});

it('reads StockAnalysis Forward PE from the quote page', () => {
  expect(readStockAnalysisForwardPe('peRatio:"38.49",forwardPE:"36.72",dividend:"$1.08"')).toBe(36.72);
  expect(readStockAnalysisForwardPe('<html></html>')).toBeNull();
});

describe('fetchForwardPe', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('returns null when Yahoo has no fundamentals for the symbol', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('fc.yahoo.com')) {
          return new Response(null, { status: 404, headers: { 'set-cookie': 'A3=test' } });
        }
        if (String(url).includes('getcrumb')) return new Response('crumb', { status: 200 });
        return new Response('missing', { status: 404 });
      }),
    );
    await expect(fetchForwardPe('GC=F')).resolves.toBeNull();
  });

  it('falls back to StockAnalysis when Yahoo has no estimate', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const href = String(url);
        if (href.includes('fc.yahoo.com')) return new Response(null, { status: 404, headers: { 'set-cookie': 'A3=test' } });
        if (href.includes('getcrumb')) return new Response('crumb', { status: 200 });
        if (href.includes('quoteSummary')) {
          return Response.json({ quoteSummary: { result: [{ defaultKeyStatistics: { forwardPE: {} } }], error: null } });
        }
        if (href.includes('stockanalysis.com')) return new Response('forwardPE:"36.72"', { status: 200 });
        return new Response('missing', { status: 404 });
      }),
    );
    await expect(fetchForwardPe('AAPL')).resolves.toBe(36.72);
  });

  it('reuses the Yahoo session and refreshes it after a rejected crumb', async () => {
    let summaries = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const href = String(url);
        if (href.includes('fc.yahoo.com')) return new Response(null, { status: 404 });
        if (href.includes('getcrumb')) return new Response('crumb', { status: 200 });
        if (href.includes('quoteSummary')) {
          summaries += 1;
          if (summaries === 1) return new Response('no', { status: 401 });
          return Response.json({
            quoteSummary: { result: [{ defaultKeyStatistics: { forwardPE: { raw: 32.69 } } }], error: null },
          });
        }
        return new Response('missing', { status: 404 });
      }),
    );
    await expect(fetchForwardPe('AAPL')).resolves.toBe(32.69);
    await expect(fetchForwardPe('AAPL')).resolves.toBe(32.69);
  });

  it('waits out a Yahoo rate limit, then uses StockAnalysis', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const href = String(url);
        if (href.includes('fc.yahoo.com')) return new Response(null, { status: 404, headers: { 'set-cookie': 'A3=test' } });
        if (href.includes('getcrumb')) return new Response('Too Many Requests', { status: 200 });
        if (href.includes('stockanalysis.com')) return new Response('forwardPE:"0"', { status: 200 });
        return new Response('missing', { status: 404 });
      }),
    );
    await expect(fetchForwardPe('AAPL')).resolves.toBeNull();
  });

  it('returns null when StockAnalysis has no page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const href = String(url);
        if (href.includes('fc.yahoo.com')) return new Response(null, { status: 404 });
        if (href.includes('getcrumb')) return new Response('', { status: 401 });
        return new Response('missing', { status: 404 });
      }),
    );
    await expect(fetchForwardPe('ZZZZ')).resolves.toBeNull();
  });
});

it('ignores a zero StockAnalysis forward P/E', () => {
  expect(readStockAnalysisForwardPe('forwardPE:"0"')).toBeNull();
});
