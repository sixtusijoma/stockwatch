import { HttpError, getJson, route } from './http';

const HOST = 'https://query1.finance.yahoo.com';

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
export const YAHOO_HEADERS = { 'User-Agent': 'Mozilla/5.0' };

export function clearYahooSession() {
  session = null;
}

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

export async function yahooQuote<T>(symbols: string[], retry: boolean): Promise<T> {
  const { cookie, crumb } = await yahooSession();
  const url = `${HOST}/v7/finance/quote?symbols=${symbols.map(encodeURIComponent).join(',')}&overnightPrice=true&crumb=${encodeURIComponent(crumb)}`;
  try {
    return await getJson<T>(url, cookie ? { ...YAHOO_HEADERS, Cookie: cookie } : YAHOO_HEADERS);
  } catch (error) {
    if (retry && error instanceof HttpError && (error.status === 401 || error.status === 404)) {
      session = null;
      if (error.status === 401) return yahooQuote(symbols, false);
    }
    throw error;
  }
}

export async function yahooSummary<T>(symbol: string, modules: string, retry: boolean): Promise<T> {
  const { cookie, crumb } = await yahooSession();
  const url = `${HOST}/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${modules}&crumb=${encodeURIComponent(crumb)}`;
  try {
    return await getJson<T>(url, cookie ? { ...YAHOO_HEADERS, Cookie: cookie } : YAHOO_HEADERS);
  } catch (error) {
    if (retry && error instanceof HttpError && (error.status === 401 || error.status === 404)) {
      session = null;
      if (error.status === 401) return yahooSummary(symbol, modules, false);
    }
    throw error;
  }
}
