import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { PriceStream } from '../data/stream';
import { EMPTY_BOOK, freshness, publishQuote, publishTick, quoteOf } from '../logic/price-book';
import type { Quote } from '../logic/types';

const LiveContext = createContext<{
  quotes: Record<string, Quote>;
  watch: (key: string, symbols: string[]) => void;
  publish: (quote: Quote) => void;
} | null>(null);

export function LivePricesProvider({ children }: { children: ReactNode }) {
  const [book, setBook] = useState(EMPTY_BOOK);
  const groups = useRef(new Map<string, string[]>());
  const stream = useRef<PriceStream | null>(null);

  const symbols = () => [...new Set([...groups.current.values()].flat())].sort();

  const watch = useMemo(
    () => (key: string, next: string[]) => {
      if (next.length === 0) groups.current.delete(key);
      else groups.current.set(key, next);
      stream.current?.subscribe(symbols());
    },
    [],
  );

  const publish = useMemo(() => (quote: Quote) => setBook((current) => publishQuote(current, quote)), []);

  useEffect(() => {
    const client = new PriceStream({
      onTick: (tick) => setBook((current) => publishTick(current, tick)),
    });
    stream.current = client;
    client.start(symbols());

    const visible = () => (Platform.OS === 'web' ? document.visibilityState !== 'hidden' : AppState.currentState === 'active');
    const sync = () => (visible() ? client.foreground() : client.background());
    const app = AppState.addEventListener('change', sync);
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', sync);
    return () => {
      client.stop();
      app.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  const value = useMemo(() => ({ quotes: book.quotes, watch, publish }), [book.quotes, watch, publish]);
  return <LiveContext value={value}>{children}</LiveContext>;
}

export function useLiveWatch(key: string, symbols: string[]) {
  const live = use(LiveContext);
  const joined = symbols.join(',');
  useEffect(() => {
    live?.watch(key, joined === '' ? [] : joined.split(','));
    return () => live?.watch(key, []);
  }, [key, joined, live]);
}

/** Publishes this view's HTTP quote, then reads the shared latest price for the symbol. */
export function useLiveQuote(quote: Quote): Quote {
  const live = use(LiveContext);
  const publish = live?.publish;
  useEffect(() => {
    publish?.(quote);
  }, [publish, quote]);

  const shared = live ? quoteOf({ quotes: live.quotes, pending: {} }, quote.symbol) : undefined;
  if (!shared) return quote;
  return freshness(quote) > freshness(shared) ? quote : shared;
}
