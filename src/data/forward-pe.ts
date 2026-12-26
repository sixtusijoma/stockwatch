import { HttpError, getJson, getText, route } from './http';

const HOST = 'https://query1.finance.yahoo.com';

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

let session: { cookie: string; crumb: string } | null = null;

const cookieFrom = (response: Response) => {
  const parts =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie') ?? ''];
  return parts
    .map((part) => part.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
};

/** Yahoo issues crumbs to a plain browser agent more reliably than to Expo Go. */
const YAHOO_HEADERS = { 'User-Agent': 'Mozilla/5.0' };

async function yahooSession(): Promise<{ cookie: string; crumb: string }> {
  if (session) return session;
  const cookieResponse = await fetch(route('https://fc.yahoo.com'), { headers: YAHOO_HEADERS });
  const cookie = cookieFrom(cookieResponse);
  const crumbResponse = await fetch(route(`${HOST}/v1/test/getcrumb`), {
    headers: cookie ? { ...YAHOO_HEADERS, Cookie: cookie } : YAHOO_HEADERS,
  });
  if (!crumbResponse.ok) throw new HttpError(crumbResponse.status, `${HOST}/v1/test/getcrumb`);
  const crumb = (await crumbResponse.text()).trim();
  if (!crumb || /too many requests/i.test(crumb)) throw new HttpError(429, `${HOST}/v1/test/getcrumb`);
  session = { cookie, crumb };
  return session;
}

async function requestSummary(symbol: string, retry: boolean): Promise<QuoteSummary> {
  const { cookie, crumb } = await yahooSession();
  const url = `${HOST}/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=defaultKeyStatistics&crumb=${encodeURIComponent(crumb)}`;
  try {
    return await getJson<QuoteSummary>(url, cookie ? { ...YAHOO_HEADERS, Cookie: cookie } : YAHOO_HEADERS);
  } catch (error) {
    if (retry && error instanceof HttpError && (error.status === 401 || error.status === 404)) {
      session = null;
      if (error.status === 401) return requestSummary(symbol, false);
    }
    throw error;
  }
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
      session = null;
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
