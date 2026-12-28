import { keepPreviousData, queryOptions, useQueries, useQuery, type QueryClient } from '@tanstack/react-query';
import type { Catalyst } from '../logic/catalyst';
import { newYorkDay } from '../logic/format';
import { earningsMarkers, fomcMarkers, releaseMarkers, type EventCategory, type Marker } from '../logic/markers';
import { shareCounts } from '../logic/market-cap';
import { quarterlyEps, trailingEps } from '../logic/pe';
import type { Loadable, Quote, Timeframe } from '../logic/types';
import { assessMove } from '../logic/volatility';
import { fetchGlobalM2 } from './m2';
import { loadRateDecisions, loadReleases } from './macro';
import { fetchCatalyst } from './news';
import { fetchCiks, fetchEarningsReleases, fetchEpsFacts, fetchShareFacts } from './sec';
import { fetchEarningsSurprises } from './earnings';
import { fetchForwardPe } from './forward-pe';
import {
  fetchHistory,
  fetchMarketHeader,
  fetchQuote,
  fetchQuotes,
  fetchTopCrypto,
  fetchWatchRows,
  searchSymbols,
} from './yahoo';

const SECOND = 1000;
const HOUR = 3600 * SECOND;

export const useWatchRows = (symbols: string[]) =>
  useQuery({
    queryKey: ['rows', symbols],
    queryFn: () => fetchWatchRows(symbols),
    enabled: symbols.length > 0,
    refetchInterval: 15 * SECOND,
    placeholderData: keepPreviousData,
  });

export const useMarketHeader = (symbols: string[]) =>
  useQuery({
    queryKey: ['market-header', symbols],
    queryFn: () => fetchMarketHeader(symbols),
    enabled: symbols.length > 0,
    refetchInterval: 15 * SECOND,
    placeholderData: keepPreviousData,
  });

export const useQuote = (symbol: string) =>
  useQuery({ queryKey: ['quote', symbol], queryFn: () => fetchQuote(symbol), refetchInterval: 5 * SECOND });

const ciksQuery = queryOptions({ queryKey: ['ciks'], queryFn: fetchCiks, staleTime: Infinity, gcTime: Infinity });

const historyQuery = (symbol: string, timeframe: Timeframe) =>
  queryOptions({
    queryKey: ['history', symbol, timeframe],
    queryFn: () => fetchHistory(symbol, timeframe),
    staleTime: 5 * 60 * SECOND,
  });

/** Quarterly and trailing EPS in today's shares. Splits come from the full price history. */
const fundamentalsQuery = (symbol: string) =>
  queryOptions({
    queryKey: ['fundamentals', symbol],
    queryFn: async ({ client }) => {
      const [ciks, history] = await Promise.all([
        client.ensureQueryData(ciksQuery),
        client.ensureQueryData(historyQuery(symbol, 'ALL')),
      ]);
      const facts = symbol in ciks ? await fetchEpsFacts(ciks[symbol]) : [];
      const quarters = quarterlyEps(facts, history.splits);
      return { quarters, trailing: trailingEps(quarters) };
    },
    staleTime: HOUR,
  });

export const useHistory = (symbol: string, timeframe: Timeframe, enabled: boolean) =>
  useQuery({ ...historyQuery(symbol, timeframe), enabled });

export const useTrailingEps = (symbol: string, enabled: boolean) =>
  useQuery({ ...fundamentalsQuery(symbol), enabled, select: ({ trailing }) => trailing });

/** Split-adjusted shares outstanding from SEC filings, for a historical market-cap chart. */
const sharesQuery = (symbol: string) =>
  queryOptions({
    queryKey: ['shares', symbol],
    queryFn: async ({ client }) => {
      const [ciks, history] = await Promise.all([
        client.ensureQueryData(ciksQuery),
        client.ensureQueryData(historyQuery(symbol, 'ALL')),
      ]);
      const facts = symbol in ciks ? await fetchShareFacts(ciks[symbol]) : [];
      return shareCounts(facts, history.splits);
    },
    staleTime: HOUR,
  });

export const useShareCounts = (symbol: string, enabled: boolean) => useQuery({ ...sharesQuery(symbol), enabled });

export const useForwardPe = (symbol: string, enabled: boolean) =>
  useQuery({
    queryKey: ['forward-pe', symbol],
    queryFn: () => fetchForwardPe(symbol),
    enabled,
    staleTime: HOUR,
  });

export const useGlobalM2 = (enabled: boolean) =>
  useQuery({ queryKey: ['m2'], queryFn: fetchGlobalM2, enabled, staleTime: 6 * HOUR, gcTime: Infinity });

async function loadEarnings(client: QueryClient, symbol: string): Promise<Marker[]> {
  const ciks = await client.ensureQueryData(ciksQuery);
  if (!(symbol in ciks)) return [];
  const [releases, { quarters }, surprises] = await Promise.all([
    fetchEarningsReleases(ciks[symbol], newYorkDay(Date.now())),
    client.ensureQueryData(fundamentalsQuery(symbol)),
    fetchEarningsSurprises(symbol),
  ]);
  return earningsMarkers(releases, quarters, surprises);
}

async function loadMacro(): Promise<Marker[]> {
  const releases = await Promise.all([loadReleases('jobs'), loadReleases('gdp'), loadReleases('ppi')]);
  return releaseMarkers(releases.flat().sort((a, b) => a.date.localeCompare(b.date)));
}

const markersQuery = (category: EventCategory, symbol: string) =>
  queryOptions({
    queryKey: category === 'earnings' ? ['events', category, symbol] : ['events', category],
    queryFn: async ({ client }) => {
      switch (category) {
        case 'fomc':
          return fomcMarkers(await loadRateDecisions());
        case 'earnings':
          return loadEarnings(client, symbol);
        case 'cpi':
        case 'pce':
          return releaseMarkers(await loadReleases(category));
        case 'macro':
          return loadMacro();
      }
    },
    staleTime: HOUR,
    gcTime: Infinity,
  });

export type EventResult = { category: EventCategory; markers: Loadable<Marker[]>; retry: () => void };

export const useEvents = (symbol: string, categories: EventCategory[]): EventResult[] =>
  useQueries({
    queries: categories.map((category) => markersQuery(category, symbol)),
    combine: (results) =>
      results.map((result, i) => ({ category: categories[i], markers: result, retry: () => void result.refetch() })),
  });

/** The headline behind the latest move, or null when the move is ordinary or no clear news explains it. */
export function useCatalyst(quote: Quote): Catalyst | null {
  const { symbol, kind, changePct } = quote;
  const { data: daily } = useHistory(symbol, '3M', true);
  const move = assessMove(kind, changePct, daily?.points.map((point) => point.v) ?? []);
  const { data } = useQuery({
    queryKey: ['catalyst', symbol, Math.sign(changePct)],
    queryFn: async ({ client }) => {
      const ciks = kind === 'stock' ? await client.ensureQueryData(ciksQuery) : {};
      return fetchCatalyst(quote, ciks[symbol]);
    },
    enabled: move.kind === 'volatile',
    staleTime: 5 * 60 * SECOND,
  });
  return move.kind === 'volatile' && data ? data : null;
}

export const useTopCrypto = () =>
  useQuery({ queryKey: ['top-crypto'], queryFn: fetchTopCrypto, staleTime: Infinity, gcTime: Infinity });

export const useSymbolSearch = (query: string) =>
  useQuery({
    queryKey: ['search', query],
    queryFn: () => searchSymbols(query),
    enabled: query !== '',
    staleTime: HOUR,
  });

export const useSearchQuotes = (symbols: string[]) => {
  const key = [...symbols].sort();
  return useQuery({
    queryKey: ['search-quotes', key],
    queryFn: () => fetchQuotes(key),
    enabled: key.length > 0,
    placeholderData: keepPreviousData,
  });
};
