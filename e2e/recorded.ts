import type { Recorded } from './replay';

type Hit = Recorded['responses'][string];

const stripCrumb = (url: string) => url.replace(/([?&])crumb=[^&]*&?/, '$1').replace(/[?&]$/, '');

type Meta = {
  symbol: string;
  regularMarketPrice: number;
  regularMarketChangePercent?: number;
  regularMarketTime?: number;
  chartPreviousClose?: number;
};

function metasOf(recorded: Recorded): Map<string, Meta> {
  const metas = new Map<string, Meta>();
  for (const hit of Object.values(recorded.responses)) {
    if (hit.status !== 200) continue;
    try {
      const body = JSON.parse(hit.body) as {
        spark?: { result: { response: { meta: Meta }[] }[] };
        chart?: { result: { meta: Meta }[] };
      };
      for (const row of body.spark?.result ?? []) {
        const meta = row.response[0]?.meta;
        if (meta) metas.set(meta.symbol, meta);
      }
      const chart = body.chart?.result[0]?.meta;
      if (chart) metas.set(chart.symbol, chart);
    } catch {
      // Skip a recorded body that is not JSON.
    }
  }
  return metas;
}

function sparkResults(recorded: Recorded): Map<string, unknown> {
  const results = new Map<string, unknown>();
  for (const hit of Object.values(recorded.responses)) {
    if (hit.status !== 200) continue;
    try {
      const body = JSON.parse(hit.body) as { spark?: { result: { symbol: string; response: unknown[] }[] } };
      for (const row of body.spark?.result ?? []) results.set(row.symbol, row);
    } catch {
      // Skip a recorded body that is not JSON.
    }
  }
  return results;
}

function assembleSpark(recorded: Recorded, url: string): Hit | undefined {
  const parsed = new URL(url);
  const symbols = (parsed.searchParams.get('symbols') ?? '').split(',').filter(Boolean);
  const results = sparkResults(recorded);
  const rows = symbols.flatMap((symbol) => {
    const row = results.get(symbol);
    return row ? [row] : [];
  });
  if (rows.length === 0) return undefined;
  return {
    status: 200,
    contentType: 'application/json;charset=utf-8',
    body: JSON.stringify({ spark: { result: rows } }),
  };
}

export type QuotePatch = Record<string, Record<string, unknown>>;

function sharesOutstandingOf(recorded: Recorded, symbol: string): number | undefined {
  for (const [url, hit] of Object.entries(recorded.responses)) {
    if (hit.status !== 200 || !url.includes(`/quoteSummary/${symbol}?`) || !url.includes('defaultKeyStatistics')) continue;
    try {
      const stats = (
        JSON.parse(hit.body) as {
          quoteSummary: { result: { defaultKeyStatistics?: { sharesOutstanding?: { raw?: number }; impliedSharesOutstanding?: { raw?: number } } }[] };
        }
      ).quoteSummary.result[0]?.defaultKeyStatistics;
      const shares = stats?.sharesOutstanding?.raw ?? stats?.impliedSharesOutstanding?.raw;
      if (typeof shares === 'number' && shares > 0) return shares;
    } catch {
      // Skip a recorded body that is not JSON.
    }
  }
  return undefined;
}

function assembleQuote(recorded: Recorded, url: string, patches: QuotePatch): Hit | undefined {
  const symbols = (new URL(url).searchParams.get('symbols') ?? '').split(',').filter(Boolean);
  const metas = metasOf(recorded);
  const result = symbols.flatMap((symbol) => {
    const meta = metas.get(symbol);
    if (!meta) return [];
    const previous = meta.chartPreviousClose ?? meta.regularMarketPrice / (1 + (meta.regularMarketChangePercent ?? 0) / 100);
    const sharesOutstanding = sharesOutstandingOf(recorded, symbol);
    return [
      {
        symbol,
        marketState: 'CLOSED',
        regularMarketPrice: meta.regularMarketPrice,
        regularMarketChange: meta.regularMarketPrice - previous,
        regularMarketChangePercent: meta.regularMarketChangePercent ?? 0,
        regularMarketTime: meta.regularMarketTime,
        ...(sharesOutstanding
          ? { sharesOutstanding, marketCap: sharesOutstanding * meta.regularMarketPrice }
          : {}),
        ...patches[symbol],
      },
    ];
  });
  if (result.length === 0) return undefined;
  return {
    status: 200,
    contentType: 'application/json;charset=utf-8',
    body: JSON.stringify({ quoteResponse: { result, error: null } }),
  };
}

/** Looks up a recorded Yahoo response, filling in spark batches, quotes and pre/post chart URLs. */
export function recordedResponse(recorded: Recorded, target: string, patches: QuotePatch = {}): Hit | undefined {
  const stripped = stripCrumb(target);
  const direct = recorded.responses[target] ?? recorded.responses[stripped];
  if (direct) return direct;
  const withoutPrePost = stripped.replace('&includePrePost=true', '');
  if (withoutPrePost !== stripped && recorded.responses[withoutPrePost]) return recorded.responses[withoutPrePost];
  if (stripped.includes('/v7/finance/spark?')) return assembleSpark(recorded, stripped);
  if (stripped.includes('/v7/finance/quote?')) return assembleQuote(recorded, stripped, patches);
  return undefined;
}
