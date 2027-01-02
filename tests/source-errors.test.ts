import { afterEach, expect, it, vi } from 'vitest';
import { fetchReleases, fetchRateDecisions, loadRateDecisions } from '../src/data/macro';
import { fetchCatalyst } from '../src/data/news';
import { fetchEpsFacts, fetchFilingNews, fetchShareFacts } from '../src/data/sec';
import { fetchHistory, fetchQuote, searchSymbols } from '../src/data/yahoo';
import type { Quote } from '../src/logic/types';

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

it('downloads a newer CPI release from ALFRED', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('downloaddates')) {
        return new Response('Release Dates:\n----------\n2026-12-10\n2027-01-14\n', { status: 200 });
      }
      if (href.includes('CPIAUCNS')) {
        return new Response(
          'observation_date,A,B\n2025-12-01,100,100\n2026-11-01,103,103\n2026-12-01,,104\n',
          { status: 200 },
        );
      }
      if (href.includes('alfredgraph')) {
        return new Response(
          'observation_date,A,B\n2026-11-01,110,110\n2026-12-01,,111\n',
          { status: 200 },
        );
      }
      return new Response('missing', { status: 404 });
    }),
  );
  const releases = await fetchReleases('cpi', '2026-12-10');
  expect(releases).toHaveLength(1);
  expect(releases[0]).toMatchObject({ kind: 'cpi', date: '2027-01-14', period: '2026-12-01' });
});

it('downloads core PCE without a second series, and skips a calendar with no new meeting', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('downloaddates')) {
        return new Response('Release Dates:\n----------\n2026-12-23\n2027-01-30\n', { status: 200 });
      }
      if (href.includes('alfredgraph')) {
        return new Response('observation_date,A,B\n2026-10-01,100,100\n2026-11-01,101,101\n2026-12-01,,102\n', {
          status: 200,
        });
      }
      if (href.includes('fomccalendars')) {
        return new Response('<strong>Statement:</strong> monetary20261209a', { status: 200 });
      }
      return new Response('missing', { status: 404 });
    }),
  );
  const releases = await fetchReleases('pce', '2026-12-23');
  expect(releases[0]?.date).toBe('2027-01-30');
  await expect(fetchRateDecisions('2026-12-09')).resolves.toEqual([]);
});

it('keeps shipped Fed decisions when the newer calendar cannot be read', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Network request failed');
    }),
  );
  const decisions = await loadRateDecisions();
  expect(decisions.length).toBeGreaterThan(100);
  expect(decisions.at(-1)?.date).toBe('2026-12-09');
});

it('reads a new Fed decision from the calendar and FRED', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('fomccalendars')) {
        return new Response('<strong>Statement:</strong><a href="monetary20270128a.htm">HTML</a>', { status: 200 });
      }
      if (href.includes('DFEDTARU')) {
        return new Response('d,U,L\n2027-01-27,4.5,4.25\n2027-01-29,4.25,4.0\n', { status: 200 });
      }
      return new Response('missing', { status: 404 });
    }),
  );
  await expect(fetchRateDecisions('2026-12-09')).resolves.toEqual([
    { date: '2027-01-28', range: { upper: 4.25, lower: 4, change: -0.25 } },
  ]);
});

it('treats a missing SEC EPS concept as no history, and keeps predecessor filings', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('CIK0001652044')) return new Response('missing', { status: 404 });
      if (href.includes('CIK0001288776')) {
        return json({
          units: {
            'USD/shares': [
              { start: '2025-01-01', end: '2025-03-31', val: 1.2, filed: '2025-04-25', form: '10-Q' },
              { start: '2025-01-01', end: '2025-03-31', val: 1.2, filed: '2025-04-25', form: '8-K' },
            ],
          },
        });
      }
      return new Response('missing', { status: 404 });
    }),
  );
  await expect(fetchEpsFacts(1652044)).resolves.toEqual([
    { start: '2025-01-01', end: '2025-03-31', value: 1.2, filed: '2025-04-25' },
  ]);
});

it('keeps the fiscal quarter from SEC EPS facts', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      json({
        units: {
          'USD/shares': [
            { start: '2026-04-27', end: '2026-07-26', val: 2.46, filed: '2026-08-26', form: '10-Q', fp: 'Q2' },
            { start: '2026-07-27', end: '2026-10-25', val: 2.7, filed: '2026-12-09', form: '10-K', fp: 'FY' },
          ],
        },
      }),
    ),
  );
  await expect(fetchEpsFacts(1045810)).resolves.toEqual([
    { start: '2026-04-27', end: '2026-07-26', value: 2.46, filed: '2026-08-26', period: 'Q2' },
    { start: '2026-07-27', end: '2026-10-25', value: 2.7, filed: '2026-12-09', period: 'Q4' },
  ]);
});

it('reads cover-page shares, and falls back to the balance sheet when that concept is missing', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('EntityCommonStockSharesOutstanding') && href.includes('CIK0000320193')) {
        return json({
          units: {
            shares: [
              { end: '2026-10-23', val: 14_532_182_000, filed: '2026-11-03', form: '10-K' },
              { end: '2026-10-23', val: 1, filed: '2026-11-03', form: '8-K' },
            ],
          },
        });
      }
      if (href.includes('EntityCommonStockSharesOutstanding')) return new Response('missing', { status: 404 });
      if (href.includes('CommonStockSharesOutstanding')) {
        return json({ units: { shares: [{ end: '2025-12-31', val: 100, filed: '2026-02-01', form: '10-K' }] } });
      }
      return new Response('missing', { status: 404 });
    }),
  );
  await expect(fetchShareFacts(320193)).resolves.toEqual([{ end: '2026-10-23', value: 14_532_182_000, filed: '2026-11-03' }]);
  await expect(fetchShareFacts(1)).resolves.toEqual([{ end: '2025-12-31', value: 100, filed: '2026-02-01' }]);
});

it('turns recent 8-Ks into news and ignores older or other forms', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      json({
        filings: {
          recent: {
            form: ['8-K', '10-Q', '8-K'],
            items: ['2.02,9.01', '2.02', '8.01'],
            acceptanceDateTime: ['2026-12-24T21:00:00.000Z', '2026-12-24T21:00:00.000Z', '2026-12-01T21:00:00.000Z'],
            accessionNumber: ['0001-26-000001', '0001-26-000002', '0001-26-000003'],
          },
        },
      }),
    ),
  );
  const news = await fetchFilingNews(320193, 'Apple', Date.parse('2026-12-23T00:00:00Z'));
  expect(news).toHaveLength(1);
  expect(news[0].title).toContain('Results of operations');
});

it('fails the catalyst lookup only when every news source is down', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 404 })));
  const quote: Quote = {
    symbol: 'SPY',
    name: 'SPDR S&P 500',
    kind: 'etf',
    exchange: 'NYSEArca',
    price: 1,
    change: 0,
    changePct: 0,
    at: Date.now(),
    isOpen: false,
  };
  await expect(fetchCatalyst(quote, undefined)).rejects.toThrow(/No news source/);
});

it('keeps a catalyst when only one news source answers', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (String(url).includes('feeds.finance.yahoo.com')) {
        return new Response(
          `<?xml version="1.0"?><rss><channel><item><title>Bitcoin jumps after ETF inflow</title><link>https://example.com/btc</link><pubDate>Thu, 24 Dec 2026 20:00:00 GMT</pubDate></item></channel></rss>`,
          { status: 200 },
        );
      }
      return new Response('no', { status: 404 });
    }),
  );
  const quote: Quote = {
    symbol: 'BTC-USD',
    name: 'Bitcoin',
    kind: 'crypto',
    exchange: 'Crypto',
    price: 1,
    change: 0.1,
    changePct: 8,
    at: Date.parse('2026-12-24T21:00:00Z'),
    isOpen: true,
  };
  const catalyst = await fetchCatalyst(quote, undefined);
  expect(catalyst?.headline.title).toMatch(/Bitcoin/);
});

it('reads Google News outlets and commodity headlines', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('news.google.com')) {
        return new Response(
          `<?xml version="1.0"?><rss><channel><item><title>Gold prices rise on haven demand - Kitco</title><link>https://example.com/gold</link><pubDate>Thu, 24 Dec 2026 20:00:00 GMT</pubDate><source>Kitco</source></item></channel></rss>`,
          { status: 200 },
        );
      }
      return new Response('<rss><channel></channel></rss>', { status: 200 });
    }),
  );
  const quote: Quote = {
    symbol: 'GC=F',
    name: 'Gold',
    kind: 'commodity',
    exchange: 'COMEX',
    price: 1,
    change: 0.1,
    changePct: 3,
    at: Date.parse('2026-12-24T21:00:00Z'),
    isOpen: false,
  };
  const catalyst = await fetchCatalyst(quote, undefined);
  expect(catalyst?.headline.outlet).toBe('Kitco');
});

it('drops chart bars with no close and rejects symbols the app does not cover', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('/chart/MUT')) {
        return json({
          chart: {
            result: [
              {
                meta: {
                  symbol: 'MUT',
                  instrumentType: 'MUTUALFUND',
                  fullExchangeName: 'Nasdaq',
                  regularMarketPrice: 10,
                  regularMarketChangePercent: 1,
                  regularMarketTime: 1798135200,
                  chartPreviousClose: 9,
                  dataGranularity: '5m',
                  currentTradingPeriod: { regular: { start: 1798113000, end: 1798135200 } },
                },
                timestamp: [1798113000, 1798113300],
                indicators: { quote: [{ close: [10, null] }] },
              },
            ],
          },
        });
      }
      if (href.includes('/chart/GC')) {
        return json({
          chart: {
            result: [
              {
                meta: {
                  symbol: 'GC=F',
                  instrumentType: 'FUTURE',
                  fullExchangeName: 'COMEX',
                  shortName: 'Gold',
                  regularMarketPrice: 3600,
                  regularMarketChangePercent: -0.4,
                  regularMarketTime: 1798135200,
                  chartPreviousClose: 10,
                  dataGranularity: '1d',
                  currentTradingPeriod: { regular: { start: 1798113000, end: 1798135200 } },
                },
                timestamp: [1798048800, 1798135200],
                indicators: { quote: [{ open: [3500, 3550], close: [3510, 3600] }] },
                events: { splits: {} },
              },
            ],
          },
        });
      }
      return new Response('missing', { status: 404 });
    }),
  );
  await expect(fetchQuote('MUT')).rejects.toThrow(/does not cover/);
  const gold = await fetchHistory('GC=F', '1Y');
  expect(gold.baseline).toBe(3500);
});

it('keeps US stocks, dollar coins and indexes, and drops the rest of Yahoo search', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      json({
        quotes: [
          { symbol: 'AAPL', quoteType: 'EQUITY', exchange: 'NMS', exchDisp: 'NASDAQ', longname: 'Apple Inc.' },
          { symbol: 'VOD', quoteType: 'EQUITY', exchange: 'LSE', exchDisp: 'London', shortname: 'Vodafone' },
          { symbol: 'BTC-USD', quoteType: 'CRYPTOCURRENCY', exchange: 'CCC', exchDisp: 'CCC', shortname: 'Bitcoin USD' },
          { symbol: 'ETH-BTC', quoteType: 'CRYPTOCURRENCY', exchange: 'CCC', exchDisp: 'CCC', shortname: 'Ethereum BTC' },
          { symbol: 'BTC-EUR', quoteType: 'CRYPTOCURRENCY', exchange: 'CCC', exchDisp: 'CCC', shortname: 'Bitcoin EUR' },
          { symbol: 'GC=F', quoteType: 'FUTURE', exchange: 'CMX', exchDisp: 'COMEX', shortname: 'Gold' },
          { symbol: 'XYZ', quoteType: 'INDEX', exchange: 'NMS', exchDisp: 'NASDAQ' },
        ],
      }),
    ),
  );
  const hits = await searchSymbols('a');
  expect(hits.map((hit) => hit.symbol)).toEqual(['AAPL', 'BTC-USD', 'ETH-BTC', 'XYZ']);
});
