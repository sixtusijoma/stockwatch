import type { NewsItem } from '../logic/catalyst';
import type { FiscalQuarter } from '../logic/format';
import type { ShareFact } from '../logic/market-cap';
import type { EpsFact } from '../logic/pe';
import { getJson, getText, HttpError } from './http';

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

type Fact = { start: string; end: string; val: number; filed: string; form: string; fp?: string };

const QUARTER_MS = 125 * 86_400_000;

/** 10-K quarter facts are tagged FY; a duration under a quarter and a bit is still fiscal Q4. */
function fiscalPeriod(fp: string | undefined, start: string, end: string): FiscalQuarter | undefined {
  if (fp === 'Q1' || fp === 'Q2' || fp === 'Q3' || fp === 'Q4') return fp;
  if (fp === 'FY' && Date.parse(end) - Date.parse(start) < QUARTER_MS) return 'Q4';
  return undefined;
}

/** Only US domestic filers count: foreign issuers report per ordinary share, which may not be one ADR. */
async function fetchFiledEps(cik: number): Promise<EpsFact[]> {
  const url = `https://data.sec.gov/api/xbrl/companyconcept/CIK${padCik(cik)}/us-gaap/EarningsPerShareDiluted.json`;
  try {
    const { units } = await getJson<{ units: Record<string, Fact[]> }>(url);
    return (units['USD/shares'] ?? [])
      .filter((fact) => fact.form.startsWith('10-'))
      .map((fact) => {
        const period = fiscalPeriod(fact.fp, fact.start, fact.end);
        return { start: fact.start, end: fact.end, value: fact.val, filed: fact.filed, ...(period ? { period } : {}) };
      });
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

const documentUrl = (cik: number, accession: string, file: string) =>
  `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll('-', '')}/${file}`;

export type EarningsRelease = { date: string; url: string };

const SEARCH_PAGE = 100;
/** Production totals and the later earnings 8-K for the same quarter land within this window. */
const NEARBY_RELEASE_DAYS = 70;

type EarningsFiling = { items: string[]; eventDate: string; fileDate: string };

/**
 * The day results came out. A filing about nothing else carries that day as its event date, even
 * when it is filed later. When it bundles other events, its event date may belong to one of those.
 */
export function earningsDate({ items, eventDate, fileDate }: EarningsFiling): string {
  return items.every((item) => ['2.02', '7.01', '9.01'].includes(item)) ? eventDate : fileDate;
}

const plainText = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();

const reportsEps = (text: string) => /\bdiluted eps\b|\bearnings per share\b|\beps\b/i.test(text);

/** Production, delivery, guidance and preliminary Item 2.02 filings are not the quarterly report. */
const isOperatingUpdate = (text: string) =>
  !reportsEps(text) &&
  (/\bproduction(?:\s*,|\s+and|\s*&)\s*deliver/i.test(text) ||
    /\bvehicle production\b/i.test(text) ||
    /\b(?:revising|updating|updated) (?:its |the )?guidance\b/i.test(text) ||
    /\bpreliminary and unaudited\b/i.test(text) ||
    /\bpreliminary\b.{0,80}\b(?:financial results|results)\b/i.test(text));

const isQuarterlyResults = (text: string) =>
  /\bfinancial results for\b|\bresults for the\b.{0,80}\bquarter\b|\bquarterly results\b/i.test(text) || reportsEps(text);

/**
 * Whether an Item 2.02 8-K or its exhibit is the quarterly earnings report. Null when the cover
 * page only points at a press release and the exhibit still has to be read.
 */
export function earningsFilingKind(html: string): 'earnings' | 'other' | null {
  const plain = plainText(html);
  const item = /item\s*2\.02[\s\S]{0,1200}/i.exec(plain)?.[0] ?? plain;
  if (isOperatingUpdate(item) || isOperatingUpdate(plain)) return 'other';
  if (isQuarterlyResults(item) || isQuarterlyResults(plain)) return 'earnings';
  return null;
}

const daysApart = (from: string, to: string) => Math.abs(Date.parse(to) - Date.parse(from)) / 86_400_000;

type EarningsCandidate = EarningsRelease & { cik: number; adsh: string; file?: string };

async function filingDocument(candidate: EarningsCandidate): Promise<string> {
  if (candidate.file) return getText(documentUrl(candidate.cik, candidate.adsh, candidate.file));
  const index = await getJson<{ directory: { item: { name: string }[] } }>(
    documentUrl(candidate.cik, candidate.adsh, 'index.json'),
  );
  const file = index.directory.item
    .map((item) => item.name)
    .find((name) => /\.html?$/i.test(name) && !/index|exhibit|ex[-_]?99|^R\d+\.htm/i.test(name));
  if (!file) throw new HttpError(404, documentUrl(candidate.cik, candidate.adsh, 'index.json'));
  return getText(documentUrl(candidate.cik, candidate.adsh, file));
}

async function filingExhibit(candidate: EarningsCandidate): Promise<string | undefined> {
  const index = await getJson<{ directory: { item: { name: string }[] } }>(
    documentUrl(candidate.cik, candidate.adsh, 'index.json'),
  );
  const file = index.directory.item
    .map((item) => item.name)
    .find((name) => /\.html?$/i.test(name) && /exhibit|ex[-_]?99|dex99|pressrelease|pr\.html?$/i.test(name));
  return file ? getText(documentUrl(candidate.cik, candidate.adsh, file)) : undefined;
}

/** Keep a nearby Item 2.02 only when it is the quarterly report. Failed reads stay, so a real release is not dropped. */
async function isQuarterlyRelease(candidate: EarningsCandidate): Promise<boolean> {
  try {
    const report = earningsFilingKind(await filingDocument(candidate));
    if (report === 'earnings') return true;
    if (report === 'other') return false;
    const exhibit = await filingExhibit(candidate);
    return exhibit === undefined || earningsFilingKind(exhibit) !== 'other';
  } catch {
    return true;
  }
}

const FILING_READS = 4;

/** Read nearby filings a few at a time, so one dropped request cannot cancel the rest. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Days a company announced results, from its 8-Ks filed under Item 2.02. */
export async function fetchEarningsReleases(cik: number, today: string): Promise<EarningsRelease[]> {
  type Hit = {
    _id?: string;
    _source: {
      adsh: string;
      period_ending: string;
      file_date: string;
      items: string[] | null;
      ciks: string[];
      form?: string;
    };
  };
  type Page = { hits: { total: { value: number }; hits: Hit[] } };
  const ciks = [cik, PREDECESSORS[cik]].filter((id) => id !== undefined).map(padCik).join(',');
  const page = (from: number) =>
    getJson<Page>(
      `https://efts.sec.gov/LATEST/search-index?ciks=${ciks}&forms=8-K&startdt=2001-01-01&enddt=${today}&from=${from}`,
    );

  const first = await page(0);
  const rest = Math.ceil(first.hits.total.value / SEARCH_PAGE) - 1;
  const others = await Promise.all(Array.from({ length: rest }, (_, i) => page((i + 1) * SEARCH_PAGE)));

  const byDate = new Map<string, EarningsCandidate>();
  for (const hit of [first, ...others].flatMap(({ hits }) => hits.hits)) {
    const filing = hit._source;
    if (!filing.items?.includes('2.02') || filing.form === '8-K/A') continue;
    const { items, period_ending: eventDate, file_date: fileDate } = filing;
    const date = earningsDate({ items, eventDate, fileDate });
    const filingCik = Number(filing.ciks[0]);
    byDate.set(date, {
      date,
      url: filingUrl(filingCik, filing.adsh),
      cik: filingCik,
      adsh: filing.adsh,
      file: hit._id?.split(':')[1],
    });
  }

  const candidates = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const kept = await mapLimit(candidates, FILING_READS, async (candidate, i) => {
    const nearby = candidates.some((other, j) => j !== i && daysApart(candidate.date, other.date) <= NEARBY_RELEASE_DAYS);
    if (!nearby) return candidate;
    return (await isQuarterlyRelease(candidate)) ? candidate : undefined;
  });
  return kept.flatMap((candidate) => (candidate ? [{ date: candidate.date, url: candidate.url }] : []));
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
