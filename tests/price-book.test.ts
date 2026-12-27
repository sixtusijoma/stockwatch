import { describe, expect, it } from 'vitest';
import { EMPTY_BOOK, publishQuote, publishTick, quoteOf, type PriceBook } from '../src/logic/price-book';
import type { Quote } from '../src/logic/types';

const ether = (price: number, at: number, source: string): Quote => ({
  symbol: 'ETH-USD',
  name: source,
  kind: 'crypto',
  exchange: 'CCC',
  price,
  change: price - 1500,
  changePct: ((price - 1500) / 1500) * 100,
  at,
  isOpen: true,
});

const views = (book: PriceBook) => ({
  watchlist: quoteOf(book, 'ETH-USD'),
  header: quoteOf(book, 'ETH-USD'),
  detail: quoteOf(book, 'ETH-USD'),
});

describe('price book', () => {
  it('reconciles a fresher quote or tick across every view and never regresses', () => {
    let book = publishQuote(EMPTY_BOOK, ether(1584.43, 100, 'spark'));
    expect(views(book).watchlist?.price).toBe(1584.43);

    book = publishQuote(book, ether(1586.1, 140, 'chart'));
    expect(views(book)).toEqual({
      watchlist: expect.objectContaining({ price: 1586.1, at: 140 }),
      header: expect.objectContaining({ price: 1586.1, at: 140 }),
      detail: expect.objectContaining({ price: 1586.1, at: 140 }),
    });

    book = publishTick(book, { symbol: 'ETH-USD', price: 1587.25, time: 180 });
    expect(views(book).detail?.price).toBe(1587.25);
    expect(views(book).watchlist?.price).toBe(views(book).header?.price);
    expect(views(book).watchlist?.at).toBe(180);

    book = publishQuote(book, ether(1580, 120, 'stale spark'));
    book = publishTick(book, { symbol: 'ETH-USD', price: 1570, time: 90 });
    expect(views(book).watchlist).toEqual(views(book).detail);
    expect(views(book).detail?.price).toBe(1587.25);
    expect(views(book).detail?.at).toBe(180);

    const settled = book;
    expect(publishQuote(settled, ether(1580, 120, 'stale spark'))).toBe(settled);
  });

  it('keeps market cap when a later quote does not carry it, and takes a newer cap', () => {
    const withCap = { ...ether(1584.43, 100, 'chart'), marketCap: 3_000, sharesOutstanding: 2 };
    let book = publishQuote(EMPTY_BOOK, withCap);
    book = publishQuote(book, ether(1586.1, 140, 'spark'));
    expect(quoteOf(book, 'ETH-USD')).toMatchObject({ price: 1586.1, marketCap: 3_000, sharesOutstanding: 2 });
    book = publishQuote(book, { ...ether(1587, 180, 'chart'), marketCap: 3_100, sharesOutstanding: 2 });
    expect(quoteOf(book, 'ETH-USD')?.marketCap).toBe(3_100);
  });

  it('holds a tick that arrives before the first HTTP quote, then applies it', () => {
    let book = publishTick(EMPTY_BOOK, { symbol: 'ETH-USD', price: 1590, time: 200 });
    expect(quoteOf(book, 'ETH-USD')).toBeUndefined();
    book = publishQuote(book, ether(1584.43, 100, 'spark'));
    expect(quoteOf(book, 'ETH-USD')?.price).toBe(1590);
    expect(quoteOf(book, 'ETH-USD')?.at).toBe(200);
  });

  it('ignores an older pending tick and an empty placeholder quote', () => {
    let book = publishTick(EMPTY_BOOK, { symbol: 'ETH-USD', price: 1590, time: 200 });
    book = publishTick(book, { symbol: 'ETH-USD', price: 1500, time: 50 });
    book = publishQuote(book, ether(0, 0, 'placeholder'));
    expect(quoteOf(book, 'ETH-USD')).toBeUndefined();
    book = publishQuote(book, ether(1584.43, 100, 'spark'));
    expect(quoteOf(book, 'ETH-USD')?.price).toBe(1590);
  });
});
