import { COMMODITIES, displayName, kindOf, MARKET_HEADER_SYMBOLS } from '../logic/assets';
import { newYorkDay } from '../logic/format';
import type { SessionHours } from '../logic/market-hours';
import type { SearchHit } from '../logic/search';
import type { Point, Quote, Split, Timeframe } from '../logic/types';
import type { WatchRow } from '../logic/watch-row';
import { getJson } from './http';

const HOST = 'https://query1.finance.yahoo.com';
const DAY_MS = 86_400_000;
const SPARK_LIMIT = 20;

type Meta = {
  symbol: string;
  instrumentType: string;
  fullExchangeName: string;
  shortName?: string;
  longName?: string;
  regularMarketPrice: number;
  regularMarketChangePercent: number;
  regularMarketTime: number;
  regularMarketDayLow?: number;
  regularMarketDayHigh?: number;
  regularMarketVolume?: number;
  fiftyTwoWeekLow?: number;
  fiftyTwoWeekHigh?: number;
  chartPreviousClose: number;
  dataGranularity: string;
  currentTradingPeriod: {
    pre?: { start: number; end: number };
    regular: { start: number; end: number };
    post?: { start: number; end: number };
  };
};

type ChartResult = {
  meta: Meta;
  timestamp?: number[];
  indicators: { quote: { open?: (number | null)[]; close?: (number | null)[] }[] };
  events?: { splits?: Record<string, { date: number; numerator: number; denominator: number }> };
};

function readPoints({ timestamp = [], indicators }: ChartResult): Point[] {
  const closes = indicators.quote[0]?.close ?? [];
  return timestamp.flatMap((seconds, i) => {
    const close = closes[i];
    return close == null ? [] : [{ t: seconds * 1000, v: close }];
  });
}

const last24Hours = (points: Point[], at: number) => points.filter((point) => point.t >= at - DAY_MS);

function readQuote(meta: Meta, intraday: Point[]): Quote {
  const kind = kindOf(meta.instrumentType);
  if (!kind) throw new Error(`${meta.symbol} is a ${meta.instrumentType}, which StockWatch does not cover`);

  const at = meta.regularMarketTime * 1000;
  const price = meta.regularMarketPrice;
  // Yahoo's crypto percentage disagrees with its own prices, and its futures "previous close" is
  // wrong once a session settles, so each kind uses the figure that holds up for it.
  const previous =
    kind === 'crypto' || kind === 'currency'
      ? (last24Hours(intraday, at)[0]?.v ?? price / (1 + meta.regularMarketChangePercent / 100))
      : price / (1 + meta.regularMarketChangePercent / 100);
  const { start, end } = meta.currentTradingPeriod.regular;
  const now = Date.now();

  return {
    symbol: meta.symbol,
    name: displayName(meta.symbol, meta.longName ?? meta.shortName ?? meta.symbol),
    kind,
    exchange: meta.fullExchangeName,
    price,
    change: price - previous,
    changePct: (price / previous - 1) * 100,
    at,
    isOpen: kind === 'crypto' || kind === 'currency' || (now >= start * 1000 && now < end * 1000),
    dayLow: meta.regularMarketDayLow,
    dayHigh: meta.regularMarketDayHigh,
    yearLow: meta.fiftyTwoWeekLow,
    yearHigh: meta.fiftyTwoWeekHigh,
    volume: meta.regularMarketVolume,
  };
}

const INTERVALS: Record<Timeframe, { range: string; interval: string; intraday: boolean }> = {
  '1D': { range: '1d', interval: '5m', intraday: true },
  '1W': { range: '5d', interval: '30m', intraday: true },
  '1M': { range: '1mo', interval: '1h', intraday: true },
  '3M': { range: '3mo', interval: '1d', intraday: false },
  YTD: { range: 'ytd', interval: '1d', intraday: false },
  '1Y': { range: '1y', interval: '1d', intraday: false },
  '5Y': { range: '5y', interval: '1d', intraday: false },
  ALL: { range: 'max', interval: '1mo', intraday: false },
};

export type PriceChart = {
  points: Point[];
  /** The price the period's change is measured from. */
  baseline: number;
  /** Trading hours, for the one-day chart of assets that have them. */
  session?: { start: number; end: number };
  splits: Split[];
};

async function requestChart(symbol: string, range: string, interval: string): Promise<ChartResult> {
  const url = `${HOST}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&events=split`;
  const { chart } = await getJson<{ chart: { result: ChartResult[] } }>(url);
  return chart.result[0];
}

export const isIntraday = (timeframe: Timeframe) => INTERVALS[timeframe].intraday;

/**
 * Ends the line at the latest trade: a new point after intraday bars, or a correction to the current
 * daily bar. A thinly traded stock can have no bars yet today, which leaves only that trade.
 */
export function endAtLastTrade(points: Point[], quote: Pick<Quote, 'at' | 'price'>, timeframe: Timeframe): Point[] {
  const last = points.at(-1);
  if (!last || (isIntraday(timeframe) && quote.at > last.t)) return [...points, { t: quote.at, v: quote.price }];
  return [...points.slice(0, -1), { t: Math.max(last.t, quote.at), v: quote.price }];
}

export async function fetchQuote(symbol: string): Promise<{ quote: Quote; day: PriceChart }> {
  const isCrypto = symbol.endsWith('-USD');
  const result = await requestChart(symbol, isCrypto ? '2d' : '1d', '5m');
  const all = readPoints(result);
  const quote = readQuote(result.meta, all);
  const points = endAtLastTrade(isCrypto ? last24Hours(all, quote.at) : all, quote, '1D');
  const { start, end } = result.meta.currentTradingPeriod.regular;
  const session = {
    start: Math.min(start * 1000, points[0].t),
    end: Math.max(end * 1000, points[points.length - 1].t),
  };
  return {
    quote,
    day: {
      points,
      baseline: quote.price - quote.change,
      session: isCrypto ? undefined : session,
      splits: [],
    },
  };
}

/**
 * Yahoo stamps a monthly or quarterly bar with its first day, though it holds the last day's close.
 * It also adds the current month twice, once as a bar and once as the latest trade.
 */
export function datePointsByClose(points: Point[], granularity: string): Point[] {
  const months = Number(/^(\d+)mo$/.exec(granularity)?.[1] ?? 0);
  if (months === 0) return points;
  const latest = points[points.length - 1];
  const closed = points.slice(0, -1).map(({ t, v }) => {
    const start = new Date(t);
    return { t: Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 0), v };
  });
  return [...closed.filter((point) => point.t < latest.t), latest];
}

const MAX_POINTS = 500;

/** Keeps every nth bar, counting back from the latest, so long daily charts stay quick to draw. */
function thin(points: Point[]): Point[] {
  const step = Math.ceil(points.length / MAX_POINTS);
  return points.filter((_, i) => (points.length - 1 - i) % step === 0);
}

/**
 * Yahoo's previous close is right for stocks and ETFs. For coins and futures it is often the first
 * bar's own close, so those start from the first bar's open.
 */
function readBaseline(symbol: string, { meta, indicators }: ChartResult): number {
  const tradesAroundTheClock = symbol.endsWith('-USD') || symbol.endsWith('=F');
  const open = indicators.quote[0].open?.find((value) => value != null);
  return tradesAroundTheClock && open ? open : meta.chartPreviousClose;
}

export async function fetchHistory(symbol: string, timeframe: Timeframe): Promise<PriceChart> {
  const { range, interval } = INTERVALS[timeframe];
  const isCrypto = symbol.endsWith('-USD');
  const result = await requestChart(symbol, isCrypto && timeframe === '1W' ? '7d' : range, interval);
  const splits = Object.values(result.events?.splits ?? {}).map((split) => ({
    date: newYorkDay(split.date * 1000),
    ratio: split.numerator / split.denominator,
  }));
  return {
    points: thin(datePointsByClose(readPoints(result), result.meta.dataGranularity)),
    baseline: readBaseline(symbol, result),
    splits,
  };
}

async function requestSparkResults(symbols: string[], range: string): Promise<ChartResult[]> {
  const url = `${HOST}/v7/finance/spark?symbols=${symbols.map(encodeURIComponent).join(',')}&range=${range}&interval=15m`;
  const { spark } = await getJson<{ spark: { result: { response: ChartResult[] }[] } }>(url);
  return spark.result.map(({ response }) => response[0]);
}

function rowFromSpark(result: ChartResult): WatchRow {
  const all = readPoints(result);
  const quote = readQuote(result.meta, all);
  const points = quote.kind === 'crypto' || quote.kind === 'currency' ? last24Hours(all, quote.at) : all;
  return { quote, points };
}

async function requestSparks(symbols: string[], range: string): Promise<WatchRow[]> {
  return (await requestSparkResults(symbols, range)).map(rowFromSpark);
}

const lastSession = (points: Point[]) => {
  if (points.length === 0) return points;
  const day = newYorkDay(points[points.length - 1].t);
  return points.filter((point) => newYorkDay(point.t) === day);
};

const toMs = (window: { start: number; end: number }) => ({ start: window.start * 1000, end: window.end * 1000 });

function sessionFrom(meta: Meta): SessionHours | null {
  const { pre, regular, post } = meta.currentTradingPeriod;
  if (!pre || !post) return null;
  return { pre: toMs(pre), regular: toMs(regular), post: toMs(post) };
}

export type MarketHeader = { rows: Record<string, WatchRow>; session: SessionHours | null };

/** Yahoo’s default header strip, plus the S&P session windows used for the market-status line. */
export async function fetchMarketHeader(): Promise<MarketHeader> {
  const crypto = MARKET_HEADER_SYMBOLS.filter((symbol) => symbol.endsWith('-USD'));
  const listed = MARKET_HEADER_SYMBOLS.filter((symbol) => !symbol.endsWith('-USD'));
  const [listedResults, cryptoResults] = await Promise.all([
    requestSparkResults(listed, '1d'),
    requestSparkResults(crypto, '2d'),
  ]);
  const missing = listedResults.filter((result) => readPoints(result).length === 0).map((result) => result.meta.symbol);
  const filled = missing.length > 0 ? await requestSparkResults(missing, '5d') : [];
  const bySymbol = new Map([...listedResults, ...filled, ...cryptoResults].map((result) => [result.meta.symbol, result]));
  const rows = Object.fromEntries(
    MARKET_HEADER_SYMBOLS.flatMap((symbol) => {
      const result = bySymbol.get(symbol);
      if (!result) return [];
      const row = rowFromSpark(result);
      const points = row.quote.kind === 'crypto' || row.quote.kind === 'currency' ? row.points : lastSession(row.points);
      return [[symbol, { ...row, points: points.length > 0 ? points : row.points }]];
    }),
  );
  const session = sessionFrom(bySymbol.get('^GSPC')?.meta ?? listedResults[0]?.meta) ?? null;
  return { rows, session };
}

/** Quotes and one-day sparklines for a watchlist, keyed by symbol. */
export async function fetchWatchRows(symbols: string[]): Promise<Record<string, WatchRow>> {
  const crypto = symbols.filter((symbol) => symbol.endsWith('-USD')).sort();
  const listed = symbols.filter((symbol) => !symbol.endsWith('-USD')).sort();
  const batches = (group: string[], range: string) =>
    Array.from({ length: Math.ceil(group.length / SPARK_LIMIT) }, (_, i) =>
      requestSparks(group.slice(i * SPARK_LIMIT, (i + 1) * SPARK_LIMIT), range),
    );
  const rows = await Promise.all([...batches(listed, '1d'), ...batches(crypto, '2d')]);
  return Object.fromEntries(rows.flat().map((row) => [row.quote.symbol, row]));
}

const US_EXCHANGES = new Set(['NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'PCX', 'BTS', 'CCC', 'PNK', 'OQX', 'OQB']);

export function searchCommodities(query: string): SearchHit[] {
  const words = query.toLowerCase().split(/\s+/);
  return Object.entries(COMMODITIES)
    .filter(([symbol, { name, keywords }]) => {
      const haystack = `${symbol} ${name} ${keywords}`.toLowerCase().split(/[\s()]+/);
      return words.every((word) => haystack.some((entry) => entry.startsWith(word)));
    })
    .map(([symbol, { name }]) => ({ symbol, name, kind: 'commodity' as const, exchange: 'Futures' }));
}

/** The largest coins. Yahoo's search matches coins by name only, so tickers such as TAO need this list. */
export async function fetchTopCrypto(): Promise<SearchHit[]> {
  type Screener = { finance: { result: { quotes: { symbol: string; shortName: string }[] }[] } };
  const url = `${HOST}/v1/finance/screener/predefined/saved?scrIds=all_cryptocurrencies_us&count=150`;
  const { finance } = await getJson<Screener>(url);
  return finance.result[0].quotes
    .filter(({ symbol }) => symbol.endsWith('-USD'))
    .map(({ symbol, shortName }) => ({ symbol, name: displayName(symbol, shortName), kind: 'crypto', exchange: 'Crypto' }));
}

export async function searchSymbols(query: string): Promise<SearchHit[]> {
  type YahooHit = { symbol: string; quoteType: string; exchange: string; exchDisp: string; shortname?: string; longname?: string };
  const url = `${HOST}/v1/finance/search?q=${encodeURIComponent(query.replace('.', '-'))}&quotesCount=20&newsCount=0`;
  const { quotes } = await getJson<{ quotes: YahooHit[] }>(url);
  const hits = quotes.flatMap((hit): SearchHit[] => {
    const kind = kindOf(hit.quoteType);
    if (!kind || kind === 'commodity' || kind === 'index' || kind === 'currency' || !US_EXCHANGES.has(hit.exchange)) return [];
    if (kind === 'crypto' && !hit.symbol.endsWith('-USD')) return [];
    const name = displayName(hit.symbol, hit.longname ?? hit.shortname ?? hit.symbol);
    return [{ symbol: hit.symbol, name, kind, exchange: kind === 'crypto' ? 'Crypto' : hit.exchDisp }];
  });
  return hits;
}
