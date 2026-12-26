import { displaySymbol } from './assets';
import type { AssetKind, Loadable } from './types';

export type SearchHit = { symbol: string; name: string; kind: AssetKind; exchange: string };

/** Merges sources: exact ticker matches first, then each source in the order given, without repeats. */
export function mergeHits(query: string, ...sources: SearchHit[][]): SearchHit[] {
  const unique = new Map(sources.flat().map((hit) => [hit.symbol, hit]));
  const isExact = (hit: SearchHit) => displaySymbol(hit.symbol) === query.trim().toUpperCase();
  const hits = [...unique.values()];
  return [...hits.filter(isExact), ...hits.filter((hit) => !isExact(hit))];
}

export function matchCrypto(query: string, coins: SearchHit[]): SearchHit[] {
  const text = query.trim().toLowerCase();
  return coins.filter(
    ({ symbol, name }) => displaySymbol(symbol).toLowerCase() === text || name.toLowerCase().startsWith(text),
  );
}

/** What the search screen shows, given what is typed and how the lookup for it is going. */
export type SearchView =
  | { kind: 'suggestions' }
  | { kind: 'searching' }
  | { kind: 'failed' }
  | { kind: 'empty' }
  | { kind: 'results'; hits: SearchHit[] };

export function searchView(text: string, instant: SearchHit[], remote: Loadable<SearchHit[]>): SearchView {
  if (text.trim() === '') return { kind: 'suggestions' };
  const hits = mergeHits(text, instant, remote.status === 'success' ? remote.data : []);
  if (hits.length > 0) return { kind: 'results', hits };
  switch (remote.status) {
    case 'pending':
      return { kind: 'searching' };
    case 'error':
      return { kind: 'failed' };
    case 'success':
      return { kind: 'empty' };
  }
}
