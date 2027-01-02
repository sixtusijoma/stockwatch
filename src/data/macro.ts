import {
  keepRealReleases,
  latestPeriod,
  monthsBefore,
  parseFomcCalendar,
  parseFredCsv,
  parseReleaseDates,
  readRateDecision,
  readRelease,
  type Observations,
  type RateDecision,
  type Release,
  type ReleaseKind,
} from '../logic/macro';
import { loadConsensus } from './consensus';
import { getText } from './http';
import history from './macro-history.json';

const ALFRED = 'https://alfred.stlouisfed.org';
const FRED = 'https://fred.stlouisfed.org';

/** ALFRED silently returns only the first 12 vintages of a request. */
const VINTAGE_LIMIT = 12;

/** ALFRED release ids, with the series behind each headline figure and its companion. */
const RELEASES: Record<ReleaseKind, { id: number; main: string; second: string }> = {
  cpi: { id: 10, main: 'CPIAUCSL', second: 'CPIAUCNS' },
  pce: { id: 54, main: 'PCEPILFE', second: 'PCEPILFE' },
  jobs: { id: 50, main: 'PAYEMS', second: 'UNRATE' },
  gdp: { id: 53, main: 'GDPC1', second: 'GDPC1' },
  ppi: { id: 46, main: 'PPIFIS', second: 'PPIFID' },
};

/** The series as it stood on each date. */
async function fetchVintages(series: string, dates: string[]): Promise<Observations[]> {
  const chunks = Array.from({ length: Math.ceil(dates.length / VINTAGE_LIMIT) }, (_, i) =>
    dates.slice(i * VINTAGE_LIMIT, (i + 1) * VINTAGE_LIMIT),
  );
  const results: Observations[] = [];
  for (const chunk of chunks) {
    const start = monthsBefore(chunk[0], 18);
    const repeat = (value: string) => chunk.map(() => value).join(',');
    const url = `${ALFRED}/graph/alfredgraph.csv?id=${repeat(series)}&vintage_date=${chunk.join(',')}&cosd=${repeat(start)}`;
    results.push(...parseFredCsv(await getText(url)));
  }
  return results;
}

/** Releases after `since`. The release on `since` itself is read too, to recognize what is new. */
export async function fetchReleases(kind: ReleaseKind, since: string): Promise<Release[]> {
  const { id, main, second } = RELEASES[kind];
  const listing = await getText(`${ALFRED}/release/downloaddates?rid=${id}&ff=txt`);
  const dates = parseReleaseDates(listing).filter((date) => date >= since);
  if (dates.every((date) => date === since)) return [];

  const mains = await fetchVintages(main, dates);
  const seconds = second === main ? mains : await fetchVintages(second, dates);
  const vintages = dates.map((date, i) => {
    const period = latestPeriod(mains[i]);
    return { date, main: mains[i], second: seconds[i], period, level: mains[i].get(period)! };
  });
  return keepRealReleases(kind, vintages)
    .filter(({ date }) => date > since)
    .map((vintage) => readRelease(kind, vintage.date, vintage.main, vintage.second));
}

export async function fetchTargetRange(since: string): Promise<{ upper: Observations; lower: Observations }> {
  const start = monthsBefore(since, 1);
  const [upper, lower] = parseFredCsv(
    await getText(`${FRED}/graph/fredgraph.csv?id=DFEDTARU,DFEDTARL&cosd=${start},${start}`),
  );
  return { upper, lower };
}

export async function fetchRateDecisions(since: string): Promise<RateDecision[]> {
  const calendar = parseFomcCalendar(await getText('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'));
  const dates = calendar.filter((date) => date > since);
  if (dates.length === 0) return [];
  const { upper, lower } = await fetchTargetRange(since);
  return dates.map((date) => readRateDecision(date, upper, lower));
}

type ReleaseRow = [date: string, period: string, headline: number | null, detail: number | null];
type RateRow = [date: string, lower: number, upper: number, change: number];

const lastDate = (rows: unknown[][]) => rows[rows.length - 1][0] as string;

const withEstimate = (release: Release, forecasts: Map<string, number>): Release => {
  const estimate = release.headline === null ? undefined : forecasts.get(release.date);
  return estimate === undefined ? release : { ...release, estimate };
};

const withExpectedRate = (decision: RateDecision, forecasts: Map<string, number>): RateDecision => {
  const expectedUpper = decision.range ? forecasts.get(decision.date) : undefined;
  return expectedUpper === undefined ? decision : { ...decision, expectedUpper };
};

/** Published figures never change, so the app ships with them and only downloads what is newer. */
export async function loadReleases(kind: ReleaseKind): Promise<Release[]> {
  const rows = history[kind] as ReleaseRow[];
  const shipped = rows.map(([date, period, headline, detail]) => ({ kind, date, period, headline, detail }));
  const newer = fetchReleases(kind, lastDate(rows)).catch(() => []);
  const [extra, forecasts] = await Promise.all([newer, loadConsensus(kind)]);
  return [...shipped, ...extra].map((release) => withEstimate(release, forecasts));
}

export async function loadRateDecisions(): Promise<RateDecision[]> {
  const rows = history.fomc as RateRow[];
  const shipped = rows.map(([date, lower, upper, change]) => ({ date, range: { lower, upper, change } }));
  const newer = fetchRateDecisions(lastDate(rows)).catch(() => []);
  const [extra, forecasts] = await Promise.all([newer, loadConsensus('fomc')]);
  return [...shipped, ...extra].map((decision) => withExpectedRate(decision, forecasts));
}
