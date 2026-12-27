import type { AssetKind, Quote } from './types';

export type ExtendedSession = 'pre' | 'post' | 'overnight';

export type ExtendedHours = {
  session: ExtendedSession;
  price: number;
  change: number;
  changePct: number;
  at: number;
};

export const EXTENDED_LABELS: Record<ExtendedSession, string> = {
  pre: 'Pre-market',
  post: 'After hours',
  overnight: 'Overnight',
};

export const EXTENDED_SHORT: Record<ExtendedSession, string> = {
  pre: 'Pre',
  post: 'AH',
  overnight: 'ON',
};

const LISTED = new Set<AssetKind>(['stock', 'etf']);

export const tradesExtendedHours = (kind: AssetKind) => LISTED.has(kind);

const sessionFromState = (state: string | undefined): ExtendedSession | null => {
  if (state === 'PRE') return 'pre';
  if (state === 'POST' || state === 'POSTPOST') return 'post';
  if (state === 'OVERNIGHT' || state === 'PREPRE') return 'overnight';
  return null;
};

type QuotePrint = {
  price?: number;
  change?: number;
  changePct?: number;
  at?: number;
};

const printOf = (price: number | undefined, change: number | undefined, changePct: number | undefined, at: number | undefined, fallback: number): ExtendedHours | null => {
  if (price === undefined || price === 0) return null;
  const delta = change ?? price - fallback;
  return {
    session: 'post',
    price,
    change: delta,
    changePct: changePct ?? (fallback === 0 ? 0 : (delta / fallback) * 100),
    at: at ?? 0,
  };
};

/** Picks the extended-hours print Yahoo is showing for a stock or ETF. */
export function extendedHoursOf(
  quote: Pick<Quote, 'kind' | 'price' | 'marketState' | 'preMarket' | 'postMarket' | 'overnightMarket'>,
  { activeOnly = false }: { activeOnly?: boolean } = {},
): ExtendedHours | null {
  if (!tradesExtendedHours(quote.kind)) return null;
  const live = sessionFromState(quote.marketState);
  const pick = (session: ExtendedSession, print: QuotePrint | undefined): ExtendedHours | null => {
    const row = printOf(print?.price, print?.change, print?.changePct, print?.at, quote.price);
    return row ? { ...row, session } : null;
  };
  if (live === 'pre') return pick('pre', quote.preMarket);
  if (live === 'post') return pick('post', quote.postMarket);
  if (live === 'overnight') return pick('overnight', quote.overnightMarket) ?? pick('overnight', quote.postMarket);
  if (activeOnly) return null;
  return pick('post', quote.postMarket) ?? pick('overnight', quote.overnightMarket) ?? pick('pre', quote.preMarket);
}

export function applyTick(
  quote: Quote,
  tick: { price: number; time: number; change?: number; changePct?: number; marketHours?: number },
): Quote {
  const hours = tick.marketHours;
  if (tradesExtendedHours(quote.kind) && (hours === 0 || hours === 2 || hours === 3)) {
    const session: ExtendedSession = hours === 0 ? 'pre' : hours === 2 ? 'post' : 'overnight';
    const change = tick.change ?? tick.price - quote.price;
    const changePct = tick.changePct ?? (quote.price === 0 ? 0 : (change / quote.price) * 100);
    const print = { price: tick.price, change, changePct, at: tick.time };
    return {
      ...quote,
      marketState: session === 'pre' ? 'PRE' : session === 'post' ? 'POST' : 'OVERNIGHT',
      extended: { session, ...print },
      ...(session === 'pre' ? { preMarket: print } : session === 'post' ? { postMarket: print } : { overnightMarket: print }),
    };
  }
  const previous = quote.price - quote.change;
  const change = tick.change ?? tick.price - previous;
  const changePct = tick.changePct ?? (previous === 0 ? 0 : (change / previous) * 100);
  return {
    ...quote,
    price: tick.price,
    change,
    changePct,
    at: tick.time,
    marketState: quote.marketState === 'REGULAR' ? 'REGULAR' : quote.marketState,
    ...(quote.sharesOutstanding ? { marketCap: quote.sharesOutstanding * tick.price } : {}),
  };
}
