import { HttpError, getText } from './http';
import { clearYahooSession, yahooSummary } from './yahoo-auth';

type YahooNumber = { raw?: number };

type QuoteSummary = {
  quoteSummary: {
    result: { defaultKeyStatistics?: { forwardPE?: YahooNumber } }[] | null;
    error: { code: string } | null;
  };
};

/** Reads Yahoo's current forward P/E. Missing, zero and negative values are treated as unavailable. */
export function readForwardPe(payload: QuoteSummary): number | null {
  const raw = payload.quoteSummary.result?.[0]?.defaultKeyStatistics?.forwardPE?.raw;
  return typeof raw === 'number' && raw > 0 ? raw : null;
}

async function requestSummary(symbol: string, retry: boolean): Promise<QuoteSummary> {
  return yahooSummary<QuoteSummary>(symbol, 'defaultKeyStatistics', retry);
}

/** StockAnalysis publishes the current Forward PE on the quote page, with no key. */
export function readStockAnalysisForwardPe(html: string): number | null {
  const match = /forwardPE:"([0-9]+(?:\.[0-9]+)?)"/.exec(html);
  if (!match) return null;
  const value = Number(match[1]);
  return value > 0 ? value : null;
}

async function yahooForwardPe(symbol: string): Promise<number | null> {
  try {
    return readForwardPe(await requestSummary(symbol, true));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    if (error instanceof HttpError && error.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      clearYahooSession();
      try {
        return readForwardPe(await requestSummary(symbol, false));
      } catch {
        return null;
      }
    }
    throw error;
  }
}

async function stockAnalysisForwardPe(symbol: string): Promise<number | null> {
  try {
    return readStockAnalysisForwardPe(await getText(`https://stockanalysis.com/stocks/${symbol.toLowerCase()}/`));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

/**
 * Current forward P/E. Yahoo is tried first; StockAnalysis is the fallback when Yahoo refuses the
 * crumb or has no estimate. Null means neither source has a figure.
 */
export async function fetchForwardPe(symbol: string): Promise<number | null> {
  try {
    const yahoo = await yahooForwardPe(symbol);
    if (yahoo !== null) return yahoo;
  } catch {
    // Yahoo quoteSummary needs a crumb that is sometimes refused. StockAnalysis is the fallback.
  }
  return stockAnalysisForwardPe(symbol);
}
