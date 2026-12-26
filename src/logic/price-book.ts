import { applyTick } from './extended-hours';
import type { PricingTick } from './pricing-data';
import type { Quote } from './types';

/** Shared latest quote per symbol, plus a tick that arrived before any HTTP quote. */
export type PriceBook = {
  quotes: Record<string, Quote>;
  pending: Record<string, PricingTick>;
};

export const EMPTY_BOOK: PriceBook = { quotes: {}, pending: {} };

/** The newest print on a quote, including an extended-hours trade. */
export function freshness(quote: Quote): number {
  return Math.max(
    quote.at,
    quote.extended?.at ?? 0,
    quote.preMarket?.at ?? 0,
    quote.postMarket?.at ?? 0,
    quote.overnightMarket?.at ?? 0,
  );
}

const priced = (quote: Quote) => quote.at > 0 || quote.price !== 0;

/** Keeps the newer print and fills metadata the older quote did not have. */
function reconcile(current: Quote, incoming: Quote): Quote {
  const currentFresh = freshness(current);
  const incomingFresh = freshness(incoming);
  if (incomingFresh < currentFresh) {
    return {
      ...incoming,
      ...current,
      name: current.name || incoming.name,
      exchange: current.exchange || incoming.exchange,
      dayLow: current.dayLow ?? incoming.dayLow,
      dayHigh: current.dayHigh ?? incoming.dayHigh,
      yearLow: current.yearLow ?? incoming.yearLow,
      yearHigh: current.yearHigh ?? incoming.yearHigh,
      volume: current.volume ?? incoming.volume,
    };
  }
  if (incomingFresh > currentFresh) return { ...current, ...incoming };
  return current;
}

function withPending(book: PriceBook, quote: Quote): PriceBook {
  const tick = book.pending[quote.symbol];
  if (!tick) return { ...book, quotes: { ...book.quotes, [quote.symbol]: quote } };
  const pending = { ...book.pending };
  delete pending[quote.symbol];
  const next = tick.time < freshness(quote) ? quote : applyTick(quote, tick);
  return { quotes: { ...book.quotes, [quote.symbol]: next }, pending };
}

/** Accepts an HTTP quote from the watchlist, header, or detail page. */
export function publishQuote(book: PriceBook, quote: Quote): PriceBook {
  if (!priced(quote)) return book;
  const current = book.quotes[quote.symbol];
  const next = current ? reconcile(current, quote) : quote;
  if (current === next && !book.pending[quote.symbol]) return book;
  return withPending(book, next);
}

/** Accepts a WebSocket tick. Older ticks leave the book unchanged. */
export function publishTick(book: PriceBook, tick: PricingTick): PriceBook {
  const current = book.quotes[tick.symbol];
  if (!current) {
    const held = book.pending[tick.symbol];
    if (held && held.time > tick.time) return book;
    return { ...book, pending: { ...book.pending, [tick.symbol]: tick } };
  }
  if (tick.time < freshness(current)) return book;
  return { ...book, quotes: { ...book.quotes, [tick.symbol]: applyTick(current, tick) } };
}

export const quoteOf = (book: PriceBook, symbol: string) => book.quotes[symbol];
