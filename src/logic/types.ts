export type AssetKind = 'stock' | 'etf' | 'crypto' | 'commodity' | 'index' | 'currency';

export const TIMEFRAMES = ['1D', '1W', '1M', '3M', 'YTD', '1Y', '5Y', 'ALL'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

/** A chart sample. `t` is epoch milliseconds. */
export type Point = { t: number; v: number };

/** A chart sample that may be undefined for that moment, such as P/E while earnings are negative. */
export type GapPoint = { t: number; v: number | null };

export type Split = { date: string; ratio: number };

export type SessionPrint = {
  price: number;
  change: number;
  changePct: number;
  at: number;
};

export type Quote = {
  symbol: string;
  name: string;
  kind: AssetKind;
  exchange: string;
  /** Yahoo’s quote currency, such as `USD` or `BTC`. */
  currency?: string;
  price: number;
  /** Change since the previous close; for crypto, over the last 24 hours. */
  change: number;
  changePct: number;
  /** Time of the last trade. */
  at: number;
  isOpen: boolean;
  dayLow?: number;
  dayHigh?: number;
  yearLow?: number;
  yearHigh?: number;
  volume?: number;
  /** Yahoo’s figure, or shares outstanding times price when Yahoo omits the cap. */
  marketCap?: number;
  /** Shares that keep `marketCap` in step with live price ticks. */
  sharesOutstanding?: number;
  marketState?: string;
  preMarket?: SessionPrint;
  postMarket?: SessionPrint;
  overnightMarket?: SessionPrint;
  extended?: {
    session: 'pre' | 'post' | 'overnight';
    price: number;
    change: number;
    changePct: number;
    at: number;
  };
};

/**
 * The states of a download. React Query results fit this shape. A refresh that fails keeps the last
 * successful `data`, so a screen can stay on what it already showed.
 */
export type Loadable<T> =
  | { status: 'pending'; data?: T }
  | { status: 'error'; data?: T }
  | { status: 'success'; data: T };

/** Maps a React Query result onto `Loadable`, keeping data through a failed refresh. */
export function asLoadable<T>(query: { status: Loadable<T>['status']; data: T | undefined }): Loadable<T> {
  if (query.data !== undefined) {
    return query.status === 'error' ? { status: 'error', data: query.data } : { status: 'success', data: query.data };
  }
  return query.status === 'error' ? { status: 'error' } : { status: 'pending' };
}
