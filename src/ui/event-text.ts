import { earningsResult } from '../logic/earnings';
import { formatDay, formatMonth, formatPrice, formatQuarter, formatRateRange, formatRevenue, formatRevenueLine } from '../logic/format';
import type { Release, ReleaseKind } from '../logic/macro';
import type { EventCategory, MarkerEvent } from '../logic/markers';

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
  fomc: 'FOMC rate decisions since 1994',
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

export type EventDetails = {
  title: string;
  /** Compact line shown while scrubbing, which never changes the chart’s place on the page. */
  caption: string;
  /** When it came out, never the period it covers. */
  released: string;
  figures: Figure[];
  note: string;
  link?: { label: string; url: string };
};

const sign = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '');
const signedPercent = (value: number | null) =>
  value === null ? 'n/a' : `${sign(value)}${Math.abs(value).toFixed(1)}%`;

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

function releaseNote({ kind, headline, detail }: Release): string {
  const gap = headline === null || (detail === null && kind !== 'gdp');
  return gap
    ? 'n/a: the earlier month needed for the comparison was never published. Figures are as first released.'
    : 'Figures as first released that day, before revisions. Source: ALFRED, St. Louis Fed.';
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
      return {
        title,
        caption: title,
        released,
        figures: [
          { value: band, label: 'target rate' },
          { value: points === 0 ? 'No change' : `${change > 0 ? '+' : '−'}${points} bp`, label: 'from before' },
        ],
        note: 'Sources: Federal Reserve calendar, FRED.',
      };
    }
    case 'earnings': {
      const { date, url, quarter, yearBefore, surprise } = event.earnings;
      const epsActual = surprise?.epsActual ?? quarter?.value;
      const result =
        surprise?.epsActual !== undefined && surprise.epsEstimate !== undefined
          ? earningsResult(surprise.epsActual, surprise.epsEstimate)
          : undefined;
      const revenue =
        surprise?.revenueActual === undefined ? undefined : formatRevenueLine(surprise.revenueActual, surprise.revenueEstimate);
      // The caption’s dollar figures are revenue, so the beat or miss has to say it is EPS.
      const epsResult = result ? `EPS ${result}` : undefined;
      const caption = [epsResult, revenue].filter(Boolean).join(' · ') || 'Quarterly results';
      return {
        title: epsResult ? `${epsResult} · Quarterly results` : 'Quarterly results',
        caption,
        released: `Released ${formatDay(date)}`,
        figures: [
          ...(result ? [{ value: result, label: 'vs EPS estimate' }] : []),
          ...(epsActual !== undefined ? [{ value: formatPrice(epsActual), label: 'diluted EPS' }] : []),
          ...(surprise?.epsEstimate !== undefined ? [{ value: formatPrice(surprise.epsEstimate), label: 'EPS estimate' }] : []),
          ...(surprise?.revenueActual !== undefined
            ? [{ value: formatRevenue(surprise.revenueActual), label: 'revenue' }]
            : []),
          ...(surprise?.revenueEstimate !== undefined
            ? [{ value: formatRevenue(surprise.revenueEstimate), label: 'revenue estimate' }]
            : []),
          ...(yearBefore ? [{ value: formatPrice(yearBefore.value), label: 'EPS a year earlier' }] : []),
        ],
        note: quarter
          ? `For the quarter ended ${formatDay(quarter.end)}, in today’s shares. EPS from SEC filings. Beat or miss and revenue from Yahoo Finance, with StockAnalysis for older revenue and Finviz when it still publishes the revenue consensus.`
          : 'SEC data has no EPS for this quarter.',
        link: { label: 'Open the SEC filing', url },
      };
    }
    case 'release': {
      const { release } = event;
      const period = release.kind === 'gdp' ? formatQuarter(release.period) : formatMonth(release.period);
      const title = `${RELEASE_NAMES[release.kind]} for ${period}`;
      return {
        title,
        caption: title,
        released: `Released ${formatDay(release.date)}`,
        figures: releaseFigures(release),
        note: releaseNote(release),
      };
    }
  }
}
