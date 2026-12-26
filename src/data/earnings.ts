import { mergeSurprises, type EarningsSurprise } from '../logic/earnings';
import { HttpError, getText } from './http';
import { yahooSummary } from './yahoo-auth';

type YahooNumber = { raw?: number; fmt?: string };

type QuoteSummary = {
  quoteSummary: {
    result:
      | {
          earnings?: {
            earningsChart?: {
              quarterly?: {
                actual?: YahooNumber;
                estimate?: YahooNumber;
                periodEndDate?: YahooNumber;
                reportedDate?: YahooNumber;
              }[];
            };
            financialsChart?: { quarterly?: { date?: string; revenue?: YahooNumber }[] };
          };
          earningsHistory?: {
            history?: {
              epsActual?: YahooNumber;
              epsEstimate?: YahooNumber;
              quarter?: YahooNumber;
            }[];
          };
          incomeStatementHistoryQuarterly?: {
            incomeStatementHistory?: { endDate?: YahooNumber; totalRevenue?: YahooNumber }[];
          };
        }[]
      | null;
    error: { code: string } | null;
  };
};

const dayFromUnix = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);

const raw = (value?: YahooNumber) => (typeof value?.raw === 'number' ? value.raw : undefined);

/** Last four reported quarters: EPS actual vs estimate, and revenue where Yahoo has it. */
export function readYahooSurprises(payload: QuoteSummary): EarningsSurprise[] {
  const result = payload.quoteSummary.result?.[0];
  if (!result) return [];
  const byQuarter = new Map<string, EarningsSurprise>();

  const put = (quarterEnd: string, patch: EarningsSurprise) => {
    const current = byQuarter.get(quarterEnd) ?? { quarterEnd };
    byQuarter.set(quarterEnd, { ...current, ...patch, quarterEnd });
  };

  for (const row of result.earningsHistory?.history ?? []) {
    if (row.quarter?.raw === undefined) continue;
    put(dayFromUnix(row.quarter.raw), {
      quarterEnd: dayFromUnix(row.quarter.raw),
      epsActual: raw(row.epsActual),
      epsEstimate: raw(row.epsEstimate),
    });
  }

  for (const row of result.earnings?.earningsChart?.quarterly ?? []) {
    if (row.periodEndDate?.raw === undefined) continue;
    const quarterEnd = dayFromUnix(row.periodEndDate.raw);
    put(quarterEnd, {
      quarterEnd,
      reported: row.reportedDate?.raw !== undefined ? dayFromUnix(row.reportedDate.raw) : undefined,
      epsActual: raw(row.actual),
      epsEstimate: raw(row.estimate),
    });
  }

  for (const row of result.incomeStatementHistoryQuarterly?.incomeStatementHistory ?? []) {
    if (row.endDate?.raw === undefined || raw(row.totalRevenue) === undefined) continue;
    put(dayFromUnix(row.endDate.raw), { quarterEnd: dayFromUnix(row.endDate.raw), revenueActual: raw(row.totalRevenue) });
  }

  // financialsChart labels quarters as 3Q2026 rather than a date; attach by matching nearby history rows.
  const labels = result.earnings?.financialsChart?.quarterly ?? [];
  const history = [...byQuarter.values()].sort((a, b) => a.quarterEnd.localeCompare(b.quarterEnd));
  labels.forEach((row, i) => {
    const revenue = raw(row.revenue);
    const target = history[history.length - labels.length + i];
    if (revenue === undefined || !target) return;
    put(target.quarterEnd, { quarterEnd: target.quarterEnd, revenueActual: revenue });
  });

  return [...byQuarter.values()].sort((a, b) => a.quarterEnd.localeCompare(b.quarterEnd));
}

const dayFromUnixMaybe = (seconds?: number) => (seconds === undefined ? undefined : dayFromUnix(seconds));

type FinvizEvent = {
  eventType?: string;
  dateTimestamp?: number;
  fiscalEndDate?: number;
  epsActual?: number;
  epsEstimate?: number;
  salesActual?: number;
  salesEstimate?: number;
};

const millions = (value?: number) => (typeof value === 'number' ? value * 1_000_000 : undefined);

/** Finviz quote pages embed reported quarters with sales actual vs consensus, in millions of dollars. */
export function readFinvizSurprises(html: string): EarningsSurprise[] {
  const key = html.indexOf('"chartEvents":');
  if (key < 0) return [];
  const start = html.indexOf('[', key);
  if (start < 0) return [];
  let depth = 0;
  let end = -1;
  for (let i = start; i < html.length; i++) {
    if (html[i] === '[') depth += 1;
    else if (html[i] === ']') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) return [];
  let events: FinvizEvent[];
  try {
    events = JSON.parse(html.slice(start, end + 1)) as FinvizEvent[];
  } catch {
    return [];
  }
  return events.flatMap((event) => {
    if (event.eventType !== 'chartEvent/earnings' || event.fiscalEndDate === undefined) return [];
    return [
      {
        quarterEnd: dayFromUnix(event.fiscalEndDate),
        reported: dayFromUnixMaybe(event.dateTimestamp),
        epsActual: event.epsActual,
        epsEstimate: event.epsEstimate,
        revenueActual: millions(event.salesActual),
        revenueEstimate: millions(event.salesEstimate),
      },
    ];
  });
}

/** StockAnalysis quarterly financials carry actual revenue further back than Yahoo’s four-quarter window. */
export function readStockAnalysisRevenue(html: string): EarningsSurprise[] {
  const dates = /datekey:\[(.*?)\]/.exec(html)?.[1];
  const revenue = /(?:^|[,{])revenue:\[(.*?)\]/.exec(html)?.[1];
  if (!dates || !revenue) return [];
  const ends = [...dates.matchAll(/"(\d{4}-\d{2}-\d{2})"/g)].map((match) => match[1]);
  const values = revenue.split(',').map((value) => Number(value));
  return ends.flatMap((quarterEnd, i) =>
    Number.isFinite(values[i]) ? [{ quarterEnd, revenueActual: values[i] }] : [],
  );
}

async function yahooSurprises(symbol: string): Promise<EarningsSurprise[]> {
  try {
    return readYahooSurprises(
      await yahooSummary<QuoteSummary>(symbol, 'earnings,earningsHistory,incomeStatementHistoryQuarterly', true),
    );
  } catch (error) {
    if (error instanceof HttpError && (error.status === 404 || error.status === 401 || error.status === 429)) return [];
    throw error;
  }
}

async function stockAnalysisRevenue(symbol: string): Promise<EarningsSurprise[]> {
  try {
    return readStockAnalysisRevenue(
      await getText(`https://stockanalysis.com/stocks/${symbol.toLowerCase()}/financials/?p=quarterly`),
    );
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return [];
    throw error;
  }
}

async function finvizSurprises(symbol: string): Promise<EarningsSurprise[]> {
  try {
    return readFinvizSurprises(await getText(`https://finviz.com/quote.ashx?t=${encodeURIComponent(symbol)}`));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return [];
    throw error;
  }
}

/**
 * Beat/miss and revenue for recent quarters. Expected revenue is kept only when a source publishes
 * the consensus. Yahoo and StockAnalysis drop that figure after the quarter is reported; Finviz keeps it.
 */
export async function fetchEarningsSurprises(symbol: string): Promise<EarningsSurprise[]> {
  const yahoo = await yahooSurprises(symbol).catch(() => []);
  const actuals = await stockAnalysisRevenue(symbol).catch(() => []);
  const consensus = await finvizSurprises(symbol).catch(() => []);
  return mergeSurprises(mergeSurprises(yahoo, actuals), consensus);
}
