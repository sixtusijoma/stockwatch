import { XMLParser } from 'fast-xml-parser';
import { newsNames } from '../logic/assets';
import { findCatalyst, type Catalyst, type NewsItem } from '../logic/catalyst';
import type { Quote } from '../logic/types';
import { getText } from './http';
import { fetchFilingNews } from './sec';

const DAY_MS = 86_400_000;

const parser = new XMLParser({ isArray: (name) => name === 'item', parseTagValue: false, trimValues: true });

type RssItem = { title: string; link: string; pubDate: string; source?: string | { '#text': string } };

const readItems = (xml: string): RssItem[] => parser.parse(xml).rss?.channel?.item ?? [];

async function fetchYahooNews(symbol: string): Promise<NewsItem[]> {
  const url = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`;
  return readItems(await getText(url)).map(({ title, link, pubDate }) => ({
    title,
    url: link,
    outlet: 'Yahoo Finance',
    publishedAt: Date.parse(pubDate),
  }));
}

async function fetchGoogleNews(query: string): Promise<NewsItem[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  return readItems(await getText(url)).map(({ title, link, pubDate, source }) => {
    const outlet = String(source ?? 'Google News');
    return { title: title.replace(` - ${outlet}`, ''), url: link, outlet, publishedAt: Date.parse(pubDate) };
  });
}

function googleQuery({ kind, symbol }: Quote, names: string[], since: number): string {
  const after = `after:${new Date(since - DAY_MS).toISOString().slice(0, 10)}`;
  switch (kind) {
    case 'stock':
      return `"${names[0]}" ${symbol} stock ${after}`;
    case 'etf':
      return `"${names[0]}" ${after}`;
    case 'crypto':
      return `"${names[0]}" crypto ${after}`;
    case 'commodity':
      return `${names[0]} prices ${after}`;
    case 'index':
    case 'currency':
      return `"${names[0]}" ${after}`;
  }
}

/**
 * Gathers headlines around a move from every source that answers and picks the one that explains it.
 * One feed being down should not hide what the others report; all of them failing is an error.
 */
export async function fetchCatalyst(quote: Quote, cik: number | undefined): Promise<Catalyst | null> {
  const names = newsNames(quote.symbol, quote.name);
  const since = quote.at - DAY_MS;
  const results = await Promise.allSettled([
    fetchYahooNews(quote.symbol),
    fetchGoogleNews(googleQuery(quote, names, since)),
    ...(cik ? [fetchFilingNews(cik, names[0], since)] : []),
  ]);
  const answered = results.filter((result) => result.status === 'fulfilled');
  if (answered.length === 0) throw new Error('No news source answered');

  return findCatalyst(
    answered.flatMap((result) => result.value),
    {
      kind: quote.kind,
      names,
      ticker: quote.kind === 'stock' || quote.kind === 'etf' ? quote.symbol : null,
      changePct: quote.changePct,
      movedAt: quote.at,
      now: Date.now(),
    },
  );
}
