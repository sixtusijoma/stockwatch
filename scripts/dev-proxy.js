const { Buffer } = require('node:buffer');

/**
 * Development only. Browsers refuse cross-origin reads from these hosts, so `expo start --web`
 * relays them. The native app calls the hosts directly and never uses this file.
 */
const HOSTS = new Set([
  'query1.finance.yahoo.com',
  'query2.finance.yahoo.com',
  'fc.yahoo.com',
  'feeds.finance.yahoo.com',
  'news.google.com',
  'www.sec.gov',
  'data.sec.gov',
  'efts.sec.gov',
  'fred.stlouisfed.org',
  'alfred.stlouisfed.org',
  'www.federalreserve.gov',
  'data-api.ecb.europa.eu',
  'www.stat-search.boj.or.jp',
  'datacenter-web.eastmoney.com',
  'stockanalysis.com',
  'finviz.com',
  'sbcharts.investing.com',
]);

/** What iOS sends for Expo Go, so the web build sees the same responses as the phone. */
const USER_AGENT = 'Expo%20Go/58.0.9 CFNetwork/3860.100.1 Darwin/25.0.0';
/** Yahoo issues crumbs to a plain browser agent; StockAnalysis needs a phone agent. */
const YAHOO_AGENT = 'Mozilla/5.0';
const PHONE_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

/** Yahoo quoteSummary needs a cookie and crumb. The browser cannot keep Yahoo's cookies on localhost. */
const yahooCookies = new Map();

const isYahoo = (host) => host === 'fc.yahoo.com' || host.endsWith('.yahoo.com');

function rememberCookies(host, response) {
  if (!isYahoo(host)) return;
  const incoming = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  for (const cookie of incoming) {
    const pair = cookie.split(';')[0];
    const name = pair.split('=')[0];
    yahooCookies.set(name, pair);
  }
}

function yahooCookieHeader() {
  return [...yahooCookies.values()].join('; ');
}

async function proxy(req, res) {
  const target = new URL(new URL(req.url, 'http://localhost').searchParams.get('url'));
  if (!HOSTS.has(target.host)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const headers = {
      'User-Agent': target.host === 'stockanalysis.com' ? PHONE_AGENT : isYahoo(target.host) ? YAHOO_AGENT : USER_AGENT,
    };
    if (isYahoo(target.host) && yahooCookies.size > 0) headers.Cookie = yahooCookieHeader();
    const upstream = await fetch(target, { headers });
    rememberCookies(target.host, upstream);
    res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') ?? 'text/plain' });
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    res.writeHead(502).end(String(error));
  }
}

module.exports = { proxy, USER_AGENT };
