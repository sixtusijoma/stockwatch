import type { NewsItem } from '../logic/catalyst';
import type { ShareFact } from '../logic/market-cap';
import type { EpsFact } from '../logic/pe';
import { getJson, HttpError } from './http';

/** Companies that moved their listing to a new SEC registrant, whose older reports sit under the old one. */
const PREDECESSORS: Record<number, number> = {
  1652044: 1288776, // Alphabet, from Google
  1744489: 1001039, // Walt Disney, from TWDC Enterprises 18
  2115436: 34088, // ExxonMobil Holdings, from Exxon Mobil
};

const FILING_LABELS: Record<string, string> = {
  '1.01': 'Material agreement',
  '1.03': 'Bankruptcy or receivership',
  '2.01': 'Completed acquisition or sale',
  '2.02': 'Results of operations',
  '3.01': 'Listing notice',
  '5.02': 'Executive or director change',
};

const padCik = (cik: number) => String(cik).padStart(10, '0');

export async function fetchCiks(): Promise<Record<string, number>> {
  const rows = await getJson<Record<string, { cik_str: number; ticker: string }>>(
    'https://www.sec.gov/files/company_tickers.json',
  );
  return Object.fromEntries(Object.values(rows).map((row) => [row.ticker, row.cik_str]));
}

type Fact = { start: string; end: string; val: number; filed: string; form: string };

/** Only US domestic filers count: foreign issuers report per ordinary share, which may not be one ADR. */
async function fetchFiledEps(cik: number): Promise<EpsFact[]> {
  const url = `https://data.sec.gov/api/xbrl/companyconcept/CIK${padCik(cik)}/us-gaap/EarningsPerShareDiluted.json`;
  try {
    const { units } = await getJson<{ units: Record<string, Fact[]> }>(url);
    return (units['USD/shares'] ?? [])
      .filter((fact) => fact.form.startsWith('10-'))
      .map((fact) => ({ start: fact.start, end: fact.end, value: fact.val, filed: fact.filed }));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return [];
    throw error;
  }
}

export async function fetchEpsFacts(cik: number): Promise<EpsFact[]> {
  const ciks = [cik, ...(PREDECESSORS[cik] ? [PREDECESSORS[cik]] : [])];
  return (await Promise.all(ciks.map(fetchFiledEps))).flat();
}

type ShareConcept = { taxonomy: 'dei' | 'us-gaap'; tag: string };

const SHARE_CONCEPTS: ShareConcept[] = [
  { taxonomy: 'dei', tag: 'EntityCommonStockSharesOutstanding' },
  { taxonomy: 'us-gaap', tag: 'CommonStockSharesOutstanding' },
];

async function fetchFiledShares(cik: number, { taxonomy, tag }: ShareConcept): Promise<ShareFact[]> {
  const url = `https://data.sec.gov/api/xbrl/companyconcept/CIK${padCik(cik)}/${taxonomy}/${tag}.json`;
  try {
    const { units } = await getJson<{ units: Record<string, Fact[]> }>(url);
    return (units.shares ?? [])
      .filter((fact) => fact.form.startsWith('10-') && fact.val > 0)
      .map((fact) => ({ end: fact.end, value: fact.val, filed: fact.filed }));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return [];
    throw error;
  }
}

/** Cover-page shares outstanding, falling back to the balance-sheet count when the cover page is missing. */
export async function fetchShareFacts(cik: number): Promise<ShareFact[]> {
  const ciks = [cik, ...(PREDECESSORS[cik] ? [PREDECESSORS[cik]] : [])];
  const cover = (await Promise.all(ciks.map((id) => fetchFiledShares(id, SHARE_CONCEPTS[0])))).flat();
  if (cover.length > 0) return cover;
  return (await Promise.all(ciks.map((id) => fetchFiledShares(id, SHARE_CONCEPTS[1])))).flat();
}

const filingUrl = (cik: number, accession: string) =>
  `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll('-', '')}/${accession}-index.htm`;

export type EarningsRelease = { date: string; url: string };

const SEARCH_PAGE = 100;

type EarningsFiling = { items: string[]; eventDate: string; fileDate: string };

/**
 * The day results came out. A filing about nothing else carries that day as its event date, even
 * when it is filed later. When it bundles other events, its event date may belong to one of those.
 */
export function earningsDate({ items, eventDate, fileDate }: EarningsFiling): string {
  return items.every((item) => ['2.02', '7.01', '9.01'].includes(item)) ? eventDate : fileDate;
}

/** Days a company announced results, from its 8-Ks filed under Item 2.02. */
export async function fetchEarningsReleases(cik: number, today: string): Promise<EarningsRelease[]> {
  type Hit = { _source: { adsh: string; period_ending: string; file_date: string; items: string[] | null; ciks: string[] } };
  type Page = { hits: { total: { value: number }; hits: Hit[] } };
  const ciks = [cik, PREDECESSORS[cik]].filter((id) => id !== undefined).map(padCik).join(',');
  const page = (from: number) =>
    getJson<Page>(
      `https://efts.sec.gov/LATEST/search-index?ciks=${ciks}&forms=8-K&startdt=2001-01-01&enddt=${today}&from=${from}`,
    );

  const first = await page(0);
  const rest = Math.ceil(first.hits.total.value / SEARCH_PAGE) - 1;
  const others = await Promise.all(Array.from({ length: rest }, (_, i) => page((i + 1) * SEARCH_PAGE)));

  const byDate = new Map<string, EarningsRelease>();
  for (const { _source: filing } of [first, ...others].flatMap(({ hits }) => hits.hits)) {
    if (!filing.items?.includes('2.02')) continue;
    const { items, period_ending: eventDate, file_date: fileDate } = filing;
    const date = earningsDate({ items, eventDate, fileDate });
    byDate.set(date, { date, url: filingUrl(Number(filing.ciks[0]), filing.adsh) });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** The company's latest 8-Ks as news items, for matching against a price move. */
export async function fetchFilingNews(cik: number, name: string, since: number): Promise<NewsItem[]> {
  type Submissions = {
    filings: { recent: { form: string[]; items: string[]; acceptanceDateTime: string[]; accessionNumber: string[] } };
  };
  const { filings } = await getJson<Submissions>(`https://data.sec.gov/submissions/CIK${padCik(cik)}.json`);
  const { form, items, acceptanceDateTime, accessionNumber } = filings.recent;
  return form.flatMap((type, i): NewsItem[] => {
    const publishedAt = Date.parse(acceptanceDateTime[i]);
    if (type !== '8-K' || publishedAt < since) return [];
    const filingItems = items[i].split(',');
    const labels = filingItems.map((code) => FILING_LABELS[code]).filter((label) => label !== undefined);
    const title = `${name} 8-K: ${labels.join(', ') || 'Other events'}`;
    return [{ title, outlet: 'SEC EDGAR', url: filingUrl(cik, accessionNumber[i]), publishedAt, filingItems }];
  });
}
