import { peSeries, type TrailingEps } from './pe';
import type { AssetKind, GapPoint, Loadable, Point } from './types';

export type ChartMode = 'price' | 'pe';

type PriceData = { points: Point[]; baseline: number; session?: { start: number; end: number } };

type ChartDownload = 'price' | 'earnings';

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

const NO_FILED_EPS = {
  title: 'P/E isn’t available',
  reason:
    'This company’s SEC filings have no quarterly diluted EPS to read. That’s usual for foreign companies and for some with several share classes.',
};

const NEGATIVE_EPS = {
  title: 'No P/E in this period',
  reason: 'P/E needs four quarters that add up to a profit, and this company didn’t have that here.',
};

const held = <T>(load: Loadable<T>): T | undefined => ('data' in load ? load.data : undefined);

const retryOf = (price: Loadable<PriceData>, trailing?: Loadable<TrailingEps[]>): ChartDownload | null => {
  const priceStale = price.status === 'error';
  const earningsStale = trailing?.status === 'error';
  if (priceStale) return 'price';
  if (earningsStale) return 'earnings';
  return null;
};

export function chartView(
  mode: ChartMode,
  kind: AssetKind,
  price: Loadable<PriceData>,
  trailing: Loadable<TrailingEps[]>,
): ChartView {
  if (mode === 'pe' && NO_EARNINGS[kind]) return { kind: 'unavailable', ...NO_EARNINGS[kind] };

  const prices = held(price);
  if (!prices) return price.status === 'error' ? { kind: 'failed', download: 'price' } : { kind: 'loading' };
  if (mode === 'price') {
    return { kind: 'ready', mode, ...prices, stale: price.status === 'error', retry: retryOf(price) };
  }

  const eps = held(trailing);
  if (!eps) return trailing.status === 'error' ? { kind: 'failed', download: 'earnings' } : { kind: 'loading' };
  if (eps.length === 0) return { kind: 'unavailable', ...NO_FILED_EPS };
  const ratios = peSeries(prices.points, eps);
  const start = ratios.findIndex((point) => point.v !== null);
  if (start === -1) return { kind: 'unavailable', ...NEGATIVE_EPS };
  const retry = retryOf(price, trailing);
  return {
    kind: 'ready',
    mode,
    points: ratios.slice(start),
    baseline: ratios[start].v!,
    session: prices.session,
    stale: retry !== null,
    retry,
  };
}
