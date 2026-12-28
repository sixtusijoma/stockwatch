import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { fetchGlobalM2 } from '../src/data/m2';
import { loadRateDecisions, loadReleases } from '../src/data/macro';
import { fetchCatalyst } from '../src/data/news';
import { fetchCiks, fetchEarningsReleases, fetchEpsFacts, fetchFilingNews, fetchShareFacts } from '../src/data/sec';
import { fetchEarningsSurprises } from '../src/data/earnings';
import { fetchHistory, fetchMarketHeader, fetchQuote, fetchQuotes, fetchTopCrypto, fetchWatchRows, searchSymbols } from '../src/data/yahoo';
import type { Quote } from '../src/logic/types';
import { recordedResponse } from '../e2e/recorded';
import type { Recorded } from '../e2e/replay';

const fixtures = JSON.parse(readFileSync(join(__dirname, '../e2e/fixtures/market.json'), 'utf8')) as Recorded;

afterEach(() => vi.unstubAllGlobals());

function replay() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const hit = recordedResponse(fixtures, String(url));
      if (!hit) return new Response(`missing ${url}`, { status: 404 });
      return new Response(hit.body, { status: hit.status, headers: { 'content-type': hit.contentType } });
    }),
  );
}

it('reads recorded quotes, history, sparks and search', async () => {
  replay();
  const apple = await fetchQuote('AAPL');
  expect(apple.quote.symbol).toBe('AAPL');
  expect(apple.day.points.length).toBeGreaterThan(10);
  expect(apple.quote.kind).toBe('stock');
  expect(apple.quote.marketCap).toBeGreaterThan(1e12);
  expect(apple.quote.sharesOutstanding).toBeGreaterThan(1e9);

  const bitcoin = await fetchQuote('BTC-USD');
  expect(bitcoin.quote.kind).toBe('crypto');
  expect(bitcoin.day.session).toBeUndefined();

  const etherBtc = await fetchQuote('ETH-BTC');
  expect(etherBtc.quote.kind).toBe('crypto');
  expect(etherBtc.quote.currency).toBe('BTC');
  expect(etherBtc.quote.marketCap).toBeUndefined();
  expect(etherBtc.day.session).toBeUndefined();

  const year = await fetchHistory('AAPL', '1Y');
  expect(year.points.length).toBeGreaterThan(100);
  const all = await fetchHistory('AAPL', 'ALL');
  expect(all.points.length).toBeGreaterThan(10);

  const rows = await fetchWatchRows(['NVDA', 'AAPL']);
  expect(rows.AAPL.quote.name).toMatch(/Apple/);
  expect(rows.NVDA.quote.symbol).toBe('NVDA');

  const quotes = await fetchQuotes(['AMZN', 'ETH-BTC']);
  expect(quotes.AMZN.regularMarketPrice).toBeGreaterThan(0);
  expect(quotes['ETH-BTC'].regularMarketPrice).toBeGreaterThan(0);

  const hits = await searchSymbols('AAPL');
  expect(hits.some((hit) => hit.symbol === 'AAPL')).toBe(true);
  const coins = await fetchTopCrypto();
  expect(coins.some((coin) => coin.symbol === 'BTC-USD')).toBe(true);
  expect(coins.some((coin) => coin.symbol === 'ETH-BTC')).toBe(true);
  expect((await searchSymbols('ETH-BTC')).some((hit) => hit.symbol === 'ETH-BTC')).toBe(true);
  expect((await searchSymbols('eth-btc')).some((hit) => hit.symbol === 'ETH-BTC')).toBe(true);

  const header = await fetchMarketHeader();
  expect(header.rows['^GSPC']?.quote.kind).toBe('index');
  expect(header.rows['EURUSD=X']?.quote.kind).toBe('currency');
  expect(header.session?.regular.end).toBeGreaterThan(header.session?.regular.start ?? 0);

  const surprises = await fetchEarningsSurprises('AAPL');
  expect(surprises.some((row) => row.epsActual !== undefined && row.revenueActual !== undefined)).toBe(true);
});

it('reads recorded SEC filings, releases and news', async () => {
  replay();
  const ciks = await fetchCiks();
  expect(ciks.AAPL).toBe(320193);
  const facts = await fetchEpsFacts(ciks.AAPL);
  expect(facts.length).toBeGreaterThan(10);
  const shares = await fetchShareFacts(ciks.AAPL);
  expect(shares.length).toBeGreaterThan(10);
  const releases = await fetchEarningsReleases(ciks.AAPL, '2026-12-26');
  expect(releases.length).toBeGreaterThan(10);

  const quote: Quote = {
    symbol: 'MSTR',
    name: 'Strategy Inc',
    kind: 'stock',
    exchange: 'NasdaqGS',
    price: 65.9,
    change: 4.49,
    changePct: 7.31,
    at: Date.parse('2026-12-24T21:00:00Z'),
    isOpen: false,
  };
  const catalyst = await fetchCatalyst(quote, ciks.MSTR);
  expect(catalyst?.headline.title.length).toBeGreaterThan(0);
  const filings = await fetchFilingNews(ciks.MSTR, 'Strategy', quote.at - 86_400_000);
  expect(filings.every((item) => item.outlet === 'SEC EDGAR')).toBe(true);
});

it('loads shipped macro history and recorded money supply', async () => {
  replay();
  const cpi = await loadReleases('cpi');
  expect(cpi.at(-1)?.kind).toBe('cpi');
  const fed = await loadRateDecisions();
  expect(fed.length).toBeGreaterThan(100);
  const m2 = await fetchGlobalM2();
  expect(m2.points.length).toBeGreaterThan(12);
  expect(m2.coverage).toHaveLength(4);
});
