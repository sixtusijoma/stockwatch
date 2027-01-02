import { earningsResult, type EarningsResult } from '../logic/earnings';
import {
  fiscalQuarter,
  formatDay,
  formatMonth,
  formatQuarter,
  formatRate,
  formatRateRange,
  formatRevenue,
  formatShortDay,
} from '../logic/format';
import type { Release, ReleaseKind } from '../logic/macro';
import type { EarningsEvent, EventCategory, MarkerEvent } from '../logic/markers';

export const EVENT_LABELS: Record<EventCategory, string> = {
  fomc: 'Fed decisions',
  earnings: 'Earnings',
  cpi: 'CPI',
  pce: 'Core PCE',
  jobs: 'Jobs',
  gdp: 'GDP',
  ppi: 'PPI',
};

export const EVENT_DESCRIPTIONS: Record<EventCategory, string> = {
  fomc: 'FOMC rate hikes and cuts since 1994',
  earnings: 'Quarterly results, from SEC 8-K filings',
  cpi: 'Consumer prices, since 1994',
  pce: 'The Fed’s preferred inflation gauge, since 2000',
  jobs: 'Payrolls, since 1994',
  gdp: 'Gross domestic product, since 1994',
  ppi: 'Producer prices, since 2014',
};

const RELEASE_NAMES: Record<ReleaseKind, string> = {
  cpi: 'CPI',
  pce: 'Core PCE',
  jobs: 'Jobs report',
  gdp: 'GDP',
  ppi: 'PPI',
};

export type Figure = { value: string; label: string };

export type CaptionTone = 'up' | 'down' | 'muted';
export type CaptionPart = { text: string; tone?: CaptionTone };
export type CaptionLine = CaptionPart[];

export type EventDetails = {
  title: string;
  /** Compact line shown while scrubbing, which never changes the chart’s place on the page. */
  caption: string;
  /** Caption split into lines and colored Beat/Miss parts. Falls back to `caption` when omitted. */
  captionLines?: CaptionLine[];
  /** Revenue line for the earnings sheet, without the quarter heading. */
  results?: CaptionLine[];
  /** When it came out, never the period it covers. */
  released: string;
  figures: Figure[];
  note: string;
  link?: { label: string; url: string };
};

const plain = (lines: CaptionLine[]) => lines.map((line) => line.map((part) => part.text).join('')).join('\n');

const resultTone = (result: EarningsResult): CaptionTone =>
  result === 'Beat' ? 'up' : result === 'Miss' ? 'down' : 'muted';

function revenueLine(actual: number | undefined, estimate: number | undefined): CaptionLine | undefined {
  if (actual === undefined) return undefined;
  if (estimate === undefined) return [{ text: `Revenue ${formatRevenue(actual)}` }];
  const result = earningsResult(actual, estimate);
  return [
    { text: result, tone: resultTone(result) },
    { text: ` · Revenue ${formatRevenue(actual)} vs ${formatRevenue(estimate)} est.` },
  ];
}

function earningsLines(earnings: EarningsEvent): { title: string; captionLines: CaptionLine[]; results: CaptionLine[] } {
  const { date, period, quarter, surprise } = earnings;
  const label = fiscalQuarter(period ?? quarter?.period, quarter?.end);
  const title = label ? `${label} earnings` : 'Earnings';
  const revenue = revenueLine(surprise?.revenueActual, surprise?.revenueEstimate);
  const results = revenue ? [revenue] : [];
  return { title, captionLines: [[{ text: `${title} · ${formatShortDay(date)}` }], ...results], results };
}

const sign = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '');
const signedPercent = (value: number | null) =>
  value === null ? 'n/a' : `${sign(value)}${Math.abs(value).toFixed(1)}%`;
const signedPayrolls = (value: number) => `${sign(value)}${Math.abs(value)}K`;

const INFLATION_KINDS = new Set<ReleaseKind>(['cpi', 'pce', 'ppi']);

const RELEASE_STATS: Record<ReleaseKind, string> = {
  cpi: 'CPI',
  pce: 'Core PCE',
  jobs: 'Payrolls',
  gdp: 'GDP',
  ppi: 'PPI',
};

/** Higher inflation is worse for stocks, so the label follows the surprise rather than Beat/Miss. */
function releaseResult(kind: ReleaseKind, actual: number, estimate: number): { text: string; tone: CaptionTone } {
  if (INFLATION_KINDS.has(kind)) {
    if (actual > estimate) return { text: 'Hotter', tone: 'down' };
    if (actual < estimate) return { text: 'Cooler', tone: 'up' };
    return { text: 'In line', tone: 'muted' };
  }
  if (actual > estimate) return { text: 'Beat', tone: 'up' };
  if (actual < estimate) return { text: 'Miss', tone: 'down' };
  return { text: 'Met', tone: 'muted' };
}

function releaseStat(kind: ReleaseKind, value: number): string {
  return kind === 'jobs' ? signedPayrolls(value) : signedPercent(value);
}

function releaseLine(release: Release): CaptionLine | undefined {
  if (release.headline === null || release.estimate === undefined) return undefined;
  const result = releaseResult(release.kind, release.headline, release.estimate);
  return [
    { text: result.text, tone: result.tone },
    {
      text: ` · ${RELEASE_STATS[release.kind]} ${releaseStat(release.kind, release.headline)} vs ${releaseStat(release.kind, release.estimate)} est.`,
    },
  ];
}

function fedExpectationLine(decision: { range: { upper: number } | null; expectedUpper?: number }): CaptionLine | undefined {
  if (!decision.range || decision.expectedUpper === undefined) return undefined;
  const { upper } = decision.range;
  const expected = decision.expectedUpper;
  const result =
    upper > expected
      ? { text: 'Higher than expected', tone: 'down' as const }
      : upper < expected
        ? { text: 'Lower than expected', tone: 'up' as const }
        : { text: 'As expected', tone: 'muted' as const };
  return [result, { text: ` · ${formatRate(upper)} vs ${formatRate(expected)} est.` }];
}

function releaseFigures({ kind, headline, detail }: Release): Figure[] {
  if (kind === 'jobs') {
    return [
      { value: headline === null ? 'n/a' : `${sign(headline)}${Math.abs(headline)}K`, label: 'payrolls on the month' },
      { value: detail === null ? 'n/a' : `${detail.toFixed(1)}%`, label: 'unemployment rate' },
    ];
  }
  if (kind === 'gdp') {
    return [{ value: signedPercent(headline), label: 'annualized growth' }];
  }
  return [
    { value: signedPercent(headline), label: 'on the month' },
    { value: signedPercent(detail), label: 'on the year' },
  ];
}

function releaseNote({ kind, headline, detail, estimate }: Release): string {
  const gap = headline === null || (detail === null && kind !== 'gdp');
  const figures = gap
    ? 'n/a: the earlier month needed for the comparison was never published. Figures are as first released.'
    : 'Figures as first released that day, before revisions. Source: ALFRED, St. Louis Fed.';
  return estimate === undefined ? figures : `${figures} Consensus from Investing.com.`;
}

export function describeEvent(event: MarkerEvent): EventDetails {
  switch (event.type) {
    case 'fomc': {
      const { date, range } = event.decision;
      const released = `Announced ${formatDay(date)}`;
      if (!range) {
        return {
          title: 'Fed decision',
          caption: 'Fed decision',
          released,
          figures: [],
          note: 'FRED publishes the new target rate the next day.',
        };
      }
      const { lower, upper, change } = range;
      const points = Math.round(Math.abs(change) * 100);
      const band = formatRateRange(lower, upper);
      const title =
        change === 0 ? `Fed held rates · ${band}` : change > 0 ? `Fed raised ${points} bps · ${band}` : `Fed cut ${points} bps · ${band}`;
      const expectation = fedExpectationLine(event.decision);
      const captionLines = expectation ? [[{ text: title }], expectation] : undefined;
      return {
        title,
        caption: captionLines ? plain(captionLines) : title,
        captionLines,
        results: expectation ? [expectation] : undefined,
        released,
        figures: [
          { value: band, label: 'target rate' },
          { value: points === 0 ? 'No change' : `${change > 0 ? '+' : '−'}${points} bp`, label: 'from before' },
        ],
        note:
          event.decision.expectedUpper === undefined
            ? 'Sources: Federal Reserve calendar, FRED.'
            : 'Sources: Federal Reserve calendar, FRED. Consensus from Investing.com.',
      };
    }
    case 'earnings': {
      const { date, url, quarter } = event.earnings;
      const { title, captionLines, results } = earningsLines(event.earnings);
      return {
        title,
        caption: plain(captionLines),
        captionLines,
        results,
        released: `Released ${formatDay(date)}`,
        figures: [],
        note: quarter
          ? `For the quarter ended ${formatDay(quarter.end)}. Revenue from Yahoo Finance, with StockAnalysis for older quarters and Finviz when it still publishes the revenue consensus.`
          : 'Revenue from Yahoo Finance, StockAnalysis, and Finviz when those sources have it.',
        link: { label: 'Open the SEC filing', url },
      };
    }
    case 'release': {
      const { release } = event;
      const period = release.kind === 'gdp' ? formatQuarter(release.period) : formatMonth(release.period);
      const title = `${RELEASE_NAMES[release.kind]} for ${period}`;
      const line = releaseLine(release);
      const captionLines = line ? [[{ text: title }], line] : undefined;
      return {
        title,
        caption: captionLines ? plain(captionLines) : title,
        captionLines,
        results: line ? [line] : undefined,
        released: `Released ${formatDay(release.date)}`,
        figures: releaseFigures(release),
        note: releaseNote(release),
      };
    }
  }
}
