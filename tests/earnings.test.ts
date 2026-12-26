import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchEarningsSurprises, readFinvizSurprises, readStockAnalysisRevenue, readYahooSurprises } from '../src/data/earnings';
import { clearYahooSession } from '../src/data/yahoo-auth';
import { earningsResult, matchSurprise, mergeSurprises } from '../src/logic/earnings';

describe('earnings surprises', () => {
  it('calls a beat, a miss and a match', () => {
    expect(earningsResult(2.1, 1.98)).toBe('Beat');
    expect(earningsResult(1.5, 1.6)).toBe('Miss');
    expect(earningsResult(1.2, 1.2)).toBe('Met');
  });

  it('matches a release to the quarter or the report date', () => {
    const rows = [
      { quarterEnd: '2026-09-30', reported: '2026-11-02', epsActual: 2.1, epsEstimate: 1.98 },
      { quarterEnd: '2026-06-30', reported: '2026-07-30', epsActual: 2.02, epsEstimate: 1.89 },
    ];
    expect(matchSurprise(rows, '2026-09-26', '2026-11-02')?.epsActual).toBe(2.1);
    expect(matchSurprise(rows, undefined, '2026-07-31')?.quarterEnd).toBe('2026-06-30');
    expect(matchSurprise(rows, '2025-01-01', '2025-01-02')).toBeUndefined();
  });

  it('fills missing revenue from a second source without inventing estimates', () => {
    expect(
      mergeSurprises(
        [{ quarterEnd: '2026-09-30', epsActual: 2.1 }],
        [{ quarterEnd: '2026-09-26', revenueActual: 114_477_000_000 }],
      ),
    ).toEqual([{ quarterEnd: '2026-09-30', epsActual: 2.1, revenueActual: 114_477_000_000 }]);
  });
});

it('reads Yahoo EPS history and quarterly revenue', () => {
  const rows = readYahooSurprises({
    quoteSummary: {
      result: [
        {
          earningsHistory: {
            history: [
              {
                epsActual: { raw: 2.1 },
                epsEstimate: { raw: 1.98 },
                quarter: { raw: Date.parse('2026-09-30T00:00:00Z') / 1000 },
              },
            ],
          },
          earnings: {
            earningsChart: {
              quarterly: [
                {
                  actual: { raw: 2.1 },
                  estimate: { raw: 1.98 },
                  periodEndDate: { raw: Date.parse('2026-09-30T00:00:00Z') / 1000 },
                  reportedDate: { raw: Date.parse('2026-11-02T00:00:00Z') / 1000 },
                },
              ],
            },
            financialsChart: { quarterly: [{ date: '3Q2026', revenue: { raw: 114_477_000_000 } }] },
          },
          incomeStatementHistoryQuarterly: {
            incomeStatementHistory: [
              { endDate: { raw: Date.parse('2026-09-30T00:00:00Z') / 1000 }, totalRevenue: { raw: 114_477_000_000 } },
            ],
          },
        },
      ],
      error: null,
    },
  });
  expect(rows[0]).toMatchObject({ epsActual: 2.1, epsEstimate: 1.98, revenueActual: 114_477_000_000 });
  expect(readYahooSurprises({ quoteSummary: { result: null, error: { code: 'Not Found' } } })).toEqual([]);
});

it('reads Finviz sales actual vs consensus and ignores a page without earnings', () => {
  const html =
    '"chartEvents":[{"dateTimestamp":1793655000,"eventType":"chartEvent/earnings","fiscalEndDate":1790726400,"epsActual":2.1,"epsEstimate":1.98,"salesActual":114477,"salesEstimate":113404.1752},{"dateTimestamp":1,"eventType":"chartEvent/ratings"}]';
  expect(readFinvizSurprises(html)).toEqual([
    {
      quarterEnd: '2026-09-30',
      reported: '2026-11-02',
      epsActual: 2.1,
      epsEstimate: 1.98,
      revenueActual: 114_477_000_000,
      revenueEstimate: 113_404_175_200,
    },
  ]);
  expect(readFinvizSurprises('<html></html>')).toEqual([]);
  expect(readFinvizSurprises('"chartEvents":[')).toEqual([]);
  expect(readFinvizSurprises('"chartEvents":[not-json]')).toEqual([]);
});

it('reads StockAnalysis quarterly revenue and ignores a page without it', () => {
  expect(readStockAnalysisRevenue('datekey:["2026-09-26","2026-06-27"],revenue:[114477000000,109417000000]')).toEqual([
    { quarterEnd: '2026-09-26', revenueActual: 114477000000 },
    { quarterEnd: '2026-06-27', revenueActual: 109417000000 },
  ]);
  expect(readStockAnalysisRevenue('<html></html>')).toEqual([]);
});

describe('fetchEarningsSurprises', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearYahooSession();
  });

  it('uses Yahoo first and fills older revenue from StockAnalysis', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const href = String(url);
        if (href.includes('fc.yahoo.com')) return new Response(null, { status: 404, headers: { 'set-cookie': 'A3=test' } });
        if (href.includes('getcrumb')) return new Response('crumb', { status: 200 });
        if (href.includes('quoteSummary')) {
          return Response.json({
            quoteSummary: {
              result: [
                {
                  earningsHistory: {
                    history: [{ epsActual: { raw: 2.1 }, epsEstimate: { raw: 1.98 }, quarter: { raw: 1790726400 } }],
                  },
                },
              ],
              error: null,
            },
          });
        }
        if (href.includes('stockanalysis.com')) {
          return new Response('datekey:["2026-09-26"],revenue:[114477000000]', { status: 200 });
        }
        if (href.includes('finviz.com')) {
          return new Response(
            '"chartEvents":[{"dateTimestamp":1793655000,"eventType":"chartEvent/earnings","fiscalEndDate":1790726400,"salesActual":114477,"salesEstimate":113404.1752}]',
            { status: 200 },
          );
        }
        return new Response('missing', { status: 404 });
      }),
    );
    await expect(fetchEarningsSurprises('AAPL')).resolves.toEqual([
      expect.objectContaining({ epsActual: 2.1, revenueActual: 114477000000, revenueEstimate: 113404175200 }),
    ]);
  });

  it('returns an empty list when both sources refuse the symbol', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const href = String(url);
        if (href.includes('fc.yahoo.com')) return new Response(null, { status: 404 });
        if (href.includes('getcrumb')) return new Response('crumb', { status: 200 });
        return new Response('missing', { status: 404 });
      }),
    );
    await expect(fetchEarningsSurprises('ZZZZ')).resolves.toEqual([]);
  });
});
