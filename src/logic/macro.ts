export const RELEASE_KINDS = ['cpi', 'pce', 'jobs', 'gdp', 'ppi'] as const;
export type ReleaseKind = (typeof RELEASE_KINDS)[number];

/**
 * One publication of a statistic, with the figures as first published that day.
 * `period` is the month or quarter measured, always earlier than the release `date`.
 */
export type Release = {
  kind: ReleaseKind;
  date: string;
  period: string;
  /** CPI, Core PCE, PPI: change on the month, %. Jobs: payroll change, thousands. GDP: annualized growth, %. */
  headline: number | null;
  /** CPI, Core PCE, PPI: change on the year, %. Jobs: unemployment rate, %. */
  detail: number | null;
  /** Economist consensus for the headline figure, in the same units. Absent when no forecast was published. */
  estimate?: number;
};

/** A rate decision. The target range is null until FRED publishes it, the day after the meeting. */
export type RateDecision = {
  date: string;
  range: { lower: number; upper: number; change: number } | null;
  /** Consensus forecast for the upper end of the target range, in percent. */
  expectedUpper?: number;
};

export type FedMove = 'hike' | 'cut' | 'hold';

/** Hike, cut, or hold. A decision whose new range is not out yet is drawn as a hold. */
export function fedMove(decision: RateDecision): FedMove {
  const change = decision.range?.change;
  if (change === undefined || change === 0) return 'hold';
  return change > 0 ? 'hike' : 'cut';
}

export type Observations = Map<string, number>;

/** Parses a FRED CSV into one series per column; missing observations are left out. */
export function parseFredCsv(csv: string): Observations[] {
  const [header, ...rows] = csv.trim().split('\n').map((line) => line.trim().split(','));
  return header.slice(1).map((_, column) => {
    const series: Observations = new Map();
    for (const row of rows) if (row[column + 1]) series.set(row[0], Number(row[column + 1]));
    return series;
  });
}

/** ALFRED's release-date list is a text file with one ISO date per line after a preamble. */
export const parseReleaseDates = (text: string) => text.match(/^\d{4}-\d{2}-\d{2}(?=\s*$)/gm) ?? [];

export function monthsBefore(day: string, months: number): string {
  const date = new Date(day);
  date.setUTCMonth(date.getUTCMonth() - months);
  return date.toISOString().slice(0, 10);
}

const round = (value: number) => Math.round(value * 10) / 10;

function percentChange(series: Observations, period: string, months: number): number | null {
  const now = series.get(period);
  const then = series.get(monthsBefore(period, months));
  return now === undefined || then === undefined ? null : round((now / then - 1) * 100);
}

export const latestPeriod = (series: Observations) => [...series.keys()].sort().at(-1)!;

/** Reads the published figures out of the data as it stood on the release date. */
export function readRelease(kind: ReleaseKind, date: string, main: Observations, second: Observations): Release {
  const period = latestPeriod(main);
  const release = (headline: number | null, detail: number | null) => ({ kind, date, period, headline, detail });
  switch (kind) {
    case 'cpi':
    case 'pce':
    case 'ppi':
      return release(percentChange(main, period, 1), percentChange(second, period, 12));
    case 'jobs': {
      const before = main.get(monthsBefore(period, 1));
      return release(before === undefined ? null : main.get(period)! - before, second.get(period) ?? null);
    }
    case 'gdp': {
      const before = main.get(monthsBefore(period, 3));
      return release(before === undefined ? null : round(((main.get(period)! / before) ** 4 - 1) * 100), null);
    }
  }
}

/**
 * ALFRED also logs days when only seasonal factors or annual revisions were posted. A real release
 * adds a new period, except for GDP, whose second and third estimates restate the same quarter.
 */
export function keepRealReleases<T extends { period: string; level: number }>(kind: ReleaseKind, vintages: T[]): T[] {
  let estimates = 0;
  return vintages.filter((vintage, i) => {
    const previous = vintages[i - 1];
    if (!previous || vintage.period > previous.period) {
      estimates = 1;
      return true;
    }
    if (kind !== 'gdp' || vintage.level === previous.level || estimates === 3) return false;
    estimates += 1;
    return true;
  });
}

/** Dates of FOMC statements that followed a policy meeting, from the Fed's calendar page. */
export function parseFomcCalendar(html: string): string[] {
  const dates = [...html.matchAll(/<strong>Statement:<\/strong>[\s\S]{0,300}?monetary(\d{4})(\d{2})(\d{2})a/g)].map(
    ([, year, month, day]) => `${year}-${month}-${day}`,
  );
  return [...new Set(dates)].sort();
}

/** Compares the target range before a decision with the one that took effect after it. */
export function readRateDecision(date: string, upper: Observations, lower: Observations): RateDecision {
  const days = [...upper.keys()].sort();
  const before = days.findLast((day) => day < date);
  const after = days.find((day) => day > date);
  if (!before || !after) return { date, range: null };
  return {
    date,
    range: { upper: upper.get(after)!, lower: lower.get(after)!, change: upper.get(after)! - upper.get(before)! },
  };
}
