import type { FiscalQuarter } from './format';
import type { GapPoint, Point, Split } from './types';

const DAY_MS = 86_400_000;

/** One diluted EPS fact exactly as a company reported it in a 10-Q or 10-K. */
export type EpsFact = { start: string; end: string; value: number; filed: string; period?: FiscalQuarter };

export type QuarterlyEps = { start: string; end: string; value: number; filed: string; period?: FiscalQuarter };

/** Trailing twelve-month EPS, known to the market from the day `from`. */
export type TrailingEps = { from: string; quarterEnd: string; value: number };

const days = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / DAY_MS;

const isQuarter = (fact: EpsFact) => days(fact.start, fact.end) < 125;
const isYear = (fact: EpsFact) => days(fact.start, fact.end) > 340 && days(fact.start, fact.end) < 380;

/** Restates EPS in today's shares, matching Yahoo's split-adjusted prices. */
function adjustForSplits(fact: EpsFact, splits: Split[]): EpsFact {
  const ratio = splits.filter((split) => split.date > fact.filed).reduce((product, split) => product * split.ratio, 1);
  return { ...fact, value: fact.value / ratio };
}

/** Later filings repeat old periods as comparatives; the first filing is what the market saw at the time. */
function firstReported(facts: EpsFact[]): EpsFact[] {
  const byPeriod = new Map<string, EpsFact>();
  for (const fact of facts) {
    const key = `${fact.start}/${fact.end}`;
    const seen = byPeriod.get(key);
    if (!seen || fact.filed < seen.filed) byPeriod.set(key, fact);
  }
  return [...byPeriod.values()];
}

/** Split-adjusted quarterly EPS, deriving fiscal Q4 (which 10-Ks omit) as the full year less Q1 to Q3. */
export function quarterlyEps(facts: EpsFact[], splits: Split[]): QuarterlyEps[] {
  const adjusted = firstReported(facts).map((fact) => adjustForSplits(fact, splits));
  const quarters = adjusted.filter(isQuarter);
  const reportedEnds = new Set(quarters.map((quarter) => quarter.end));

  for (const year of adjusted.filter(isYear)) {
    if (reportedEnds.has(year.end)) continue;
    const inYear = quarters
      .filter((quarter) => quarter.start >= year.start && quarter.end < year.end)
      .sort((a, b) => a.end.localeCompare(b.end));
    if (inYear.length !== 3) continue;
    const q4Start = new Date(Date.parse(inYear[2].end) + DAY_MS).toISOString().slice(0, 10);
    const value = year.value - inYear.reduce((sum, quarter) => sum + quarter.value, 0);
    quarters.push({ start: q4Start, end: year.end, value, filed: year.filed, period: 'Q4' });
  }
  return quarters.sort((a, b) => a.end.localeCompare(b.end));
}

/** Sums each run of four consecutive quarters, effective from the filing that completed it. */
export function trailingEps(quarters: QuarterlyEps[]): TrailingEps[] {
  const trailing: TrailingEps[] = [];
  for (let i = 3; i < quarters.length; i++) {
    const window = quarters.slice(i - 3, i + 1);
    if (days(window[0].start, window[3].end) > 380) continue;
    trailing.push({
      from: window.map((quarter) => quarter.filed).sort()[3],
      quarterEnd: window[3].end,
      value: window.reduce((sum, quarter) => sum + quarter.value, 0),
    });
  }
  return trailing;
}

const STALE_AFTER_MS = 200 * DAY_MS;

export function trailingEpsAt(trailing: TrailingEps[], t: number): TrailingEps | undefined {
  const known = trailing.findLast((entry) => Date.parse(entry.from) <= t);
  return known && t - Date.parse(known.from) < STALE_AFTER_MS ? known : undefined;
}

/** P/E at each price. It is null before EPS history begins and while trailing earnings are negative. */
export function peSeries(prices: Point[], trailing: TrailingEps[]): GapPoint[] {
  return prices.map(({ t, v }) => {
    const eps = trailingEpsAt(trailing, t);
    return { t, v: eps && eps.value > 0 ? v / eps.value : null };
  });
}
