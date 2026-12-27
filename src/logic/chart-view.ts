import { marketCapSeries, sharesAt, type ShareCount } from './market-cap';
import { peSeries, type TrailingEps } from './pe';
import type { AssetKind, GapPoint, Loadable, Point } from './types';

export type ChartMode = 'price' | 'pe' | 'cap';

type PriceData = { points: Point[]; baseline: number; session?: { start: number; end: number } };

type ChartDownload = 'price' | 'earnings' | 'shares';

/** Inputs for a market-cap chart: filed shares when we have them, otherwise the current cap. */
export type CapInput = {
  shares: Loadable<ShareCount[]>;
  marketCap?: number;
  price: number;
  intraday: boolean;
  /** BTC ratios have a Yahoo cap in bitcoin, which would render as a misleading dollar figure. */
  btcQuoted?: boolean;
};

/** What the chart area shows. */
export type ChartView =
  | { kind: 'loading' }
  | { kind: 'failed'; download: ChartDownload }
  | { kind: 'unavailable'; title: string; reason: string }
  | {
      kind: 'ready';
      mode: ChartMode;
      points: GapPoint[];
      baseline: number;
      session?: { start: number; end: number };
      /** Set when a refresh failed and the chart is still the last one that loaded. */
      stale: boolean;
      retry: ChartDownload | null;
    };

const NO_EARNINGS: Partial<Record<AssetKind, { title: string; reason: string }>> = {
  crypto: { title: 'No P/E for crypto', reason: 'Coins have no earnings to compare the price with.' },
  commodity: { title: 'No P/E for commodities', reason: 'Futures have no earnings to compare the price with.' },
  etf: {
    title: 'No P/E history for ETFs',
    reason: 'Funds don’t report earnings per share, and no free source publishes a history of it.',
  },
  index: { title: 'No P/E for indexes', reason: 'An index has no earnings of its own to compare the price with.' },
  currency: { title: 'No P/E for currencies', reason: 'A currency pair has no earnings to compare the price with.' },
};

const NO_MARKET_CAP: Partial<Record<AssetKind, { title: string; reason: string }>> = {
  commodity: { title: 'No market cap for commodities', reason: 'A futures contract has no shares outstanding.' },
  index: { title: 'No market cap for indexes', reason: 'An index is a level, not a company or a fund.' },
  currency: { title: 'No market cap for currencies', reason: 'An exchange rate has no shares outstanding.' },
};

const NO_FILED_EPS = {
  title: 'P/E isn’t available',
  reason:
    'This company’s SEC filings have no quarterly diluted EPS to read. That’s usual for foreign companies and for some with several share classes.',
};

const NEGATIVE_EPS = {
  title: 'No P/E in this period',
  reason: 'P/E needs four quarters that add up to a profit, and this company didn’t have that here.',
};

const NO_CAP = {
  title: 'Market cap isn’t available',
  reason: 'Yahoo has no market cap or share count for this symbol.',
};

const NO_RATIO_CAP = {
  title: 'No market cap for this pair',
  reason: 'A BTC ratio is priced in bitcoin, so a dollar market cap would not match the chart.',
};

const NO_CAP_PERIOD = {
  title: 'No market cap in this period',
  reason: 'Share counts for this chart start later than the prices.',
};

const EMPTY_CAP: CapInput = { shares: { status: 'success', data: [] }, price: 0, intraday: true };

const held = <T>(load: Loadable<T>): T | undefined => ('data' in load ? load.data : undefined);

const retryOf = (price: Loadable<PriceData>, extra?: Loadable<unknown>): ChartDownload | null => {
  const priceStale = price.status === 'error';
  const extraStale = extra?.status === 'error';
  if (priceStale) return 'price';
  if (extraStale) return extra === undefined ? null : 'earnings';
  return null;
};

function peView(
  kind: AssetKind,
  price: Loadable<PriceData>,
  trailing: Loadable<TrailingEps[]>,
): ChartView {
  if (NO_EARNINGS[kind]) return { kind: 'unavailable', ...NO_EARNINGS[kind] };

  const prices = held(price);
  if (!prices) return price.status === 'error' ? { kind: 'failed', download: 'price' } : { kind: 'loading' };

  const eps = held(trailing);
  if (!eps) return trailing.status === 'error' ? { kind: 'failed', download: 'earnings' } : { kind: 'loading' };
  if (eps.length === 0) return { kind: 'unavailable', ...NO_FILED_EPS };
  const ratios = peSeries(prices.points, eps);
  const start = ratios.findIndex((point) => point.v !== null);
  if (start === -1) return { kind: 'unavailable', ...NEGATIVE_EPS };
  const retry = retryOf(price, trailing);
  return {
    kind: 'ready',
    mode: 'pe',
    points: ratios.slice(start),
    baseline: ratios[start].v!,
    session: prices.session,
    stale: retry !== null,
    retry,
  };
}

function capRetry(price: Loadable<PriceData>, shares: Loadable<ShareCount[]>): ChartDownload | null {
  if (price.status === 'error') return 'price';
  if (shares.status === 'error') return 'shares';
  return null;
}

function capView(kind: AssetKind, price: Loadable<PriceData>, cap: CapInput): ChartView {
  if (cap.btcQuoted) return { kind: 'unavailable', ...NO_RATIO_CAP };
  if (NO_MARKET_CAP[kind]) return { kind: 'unavailable', ...NO_MARKET_CAP[kind]! };

  const prices = held(price);
  if (!prices) return price.status === 'error' ? { kind: 'failed', download: 'price' } : { kind: 'loading' };

  const implied = cap.marketCap && cap.price > 0 ? cap.marketCap / cap.price : undefined;
  const historical = kind === 'stock' && !cap.intraday;
  let counts: ShareCount[] = [];
  if (historical) {
    const loaded = held(cap.shares);
    if (!loaded) {
      if (cap.shares.status === 'error' && implied) counts = [];
      else return cap.shares.status === 'error' ? { kind: 'failed', download: 'shares' } : { kind: 'loading' };
    } else counts = loaded;
  }
  if (counts.length === 0 && !implied) return { kind: 'unavailable', ...NO_CAP };

  const series = marketCapSeries(prices.points, counts, counts.length > 0 ? undefined : implied, cap.marketCap);
  const start = series.findIndex((point) => point.v !== null);
  if (start === -1) return { kind: 'unavailable', ...NO_CAP_PERIOD };
  const startShares = sharesAt(counts, series[start].t) ?? implied;
  // A sliced series starts after the price baseline, so measure change from the first cap we can draw.
  const baseline =
    start === 0 && startShares && prices.baseline > 0 ? startShares * prices.baseline : series[start].v!;
  const retry = historical ? capRetry(price, cap.shares) : price.status === 'error' ? 'price' : null;
  return {
    kind: 'ready',
    mode: 'cap',
    points: series.slice(start),
    baseline,
    session: prices.session,
    stale: retry !== null,
    retry,
  };
}

export function chartView(
  mode: ChartMode,
  kind: AssetKind,
  price: Loadable<PriceData>,
  trailing: Loadable<TrailingEps[]>,
  cap: CapInput = EMPTY_CAP,
): ChartView {
  if (mode === 'pe') return peView(kind, price, trailing);
  if (mode === 'cap') return capView(kind, price, cap);

  const prices = held(price);
  if (!prices) return price.status === 'error' ? { kind: 'failed', download: 'price' } : { kind: 'loading' };
  return { kind: 'ready', mode, ...prices, stale: price.status === 'error', retry: retryOf(price) };
}
