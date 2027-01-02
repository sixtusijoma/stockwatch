import type { ChartScale } from './chart-scale';
import { fiscalQuarter, newYorkDay, newYorkTime, type FiscalQuarter } from './format';
import { fedMove, type RateDecision, type Release } from './macro';
import { matchSurprise, type EarningsSurprise } from './earnings';
import type { QuarterlyEps } from './pe';
import type { AssetKind, GapPoint } from './types';

export const EVENT_CATEGORIES = ['fomc', 'earnings', 'cpi', 'pce', 'jobs', 'gdp', 'ppi'] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export type EarningsEvent = {
  date: string;
  url: string;
  /** Fiscal quarter these results cover, such as Q2. */
  period?: FiscalQuarter;
  /** The quarter these results cover, and the same quarter a year before, where filings have them. */
  quarter?: QuarterlyEps;
  yearBefore?: QuarterlyEps;
  surprise?: {
    epsActual?: number;
    epsEstimate?: number;
    revenueActual?: number;
    revenueEstimate?: number;
  };
};

export type MarkerEvent =
  | { type: 'fomc'; decision: RateDecision }
  | { type: 'earnings'; earnings: EarningsEvent }
  | { type: 'release'; release: Release };

export type Marker = { id: string; category: EventCategory; date: string; event: MarkerEvent };

/** A marker with its position on the current chart. */
export type PlacedMarker = Marker & { x: number };

export const categoriesFor = (kind: AssetKind): EventCategory[] =>
  EVENT_CATEGORIES.filter((category) => category !== 'earnings' || kind === 'stock');

/** Chart markers for rate hikes and cuts. Holds stay off the chart. */
export const fomcMarkers = (decisions: RateDecision[]): Marker[] =>
  decisions
    .filter((decision) => fedMove(decision) !== 'hold')
    .map((decision) => ({
      id: `fomc-${decision.date}`,
      category: 'fomc',
      date: decision.date,
      event: { type: 'fomc', decision },
    }));

export const releaseMarkers = (releases: Release[]): Marker[] =>
  releases.map((release) => ({
    id: `${release.kind}-${release.date}`,
    category: release.kind,
    date: release.date,
    event: { type: 'release', release },
  }));

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

export function earningsMarkers(
  releases: { date: string; url: string }[],
  quarters: QuarterlyEps[],
  surprises: EarningsSurprise[] = [],
): Marker[] {
  return releases.map(({ date, url }) => {
    const quarter = quarters.findLast(({ end }) => end < date && daysBetween(end, date) < 100);
    const yearBefore = quarter && quarters.find(({ end }) => Math.abs(daysBetween(end, quarter.end) - 365) < 15);
    const matched = matchSurprise(surprises, quarter?.end, date);
    const surprise = matched && {
      epsActual: matched.epsActual,
      epsEstimate: matched.epsEstimate,
      revenueActual: matched.revenueActual,
      revenueEstimate: matched.revenueEstimate,
    };
    const period = fiscalQuarter(quarter?.period, quarter?.end ?? matched?.quarterEnd);
    return {
      id: `earnings-${date}`,
      category: 'earnings',
      date,
      event: { type: 'earnings', earnings: { date, url, period, quarter, yearBefore, surprise } },
    };
  });
}

/** Usual New York publication times, used only to position markers within intraday charts. */
const USUAL_TIME: Record<EventCategory, string> = {
  fomc: '14:00',
  earnings: '12:00',
  cpi: '08:30',
  pce: '08:30',
  jobs: '08:30',
  gdp: '08:30',
  ppi: '08:30',
};

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Puts each marker at its release date and drops those outside the chart. */
export function placeMarkers(markers: Marker[], points: GapPoint[], scale: ChartScale, intraday: boolean): PlacedMarker[] {
  const first = points[0].t;
  const barOfDay = new Map(points.map((point, i) => [utcDay(point.t), scale.xs[i]]));
  const [firstDay, lastDay] = [newYorkDay(first), newYorkDay(points[points.length - 1].t)];

  const position = ({ date, category }: Marker) => {
    if (!intraday) return barOfDay.get(date) ?? scale.xAt(Date.parse(date));
    // An 8:30 AM release on the chart's first day precedes the opening bell, so it sits at the open.
    const t = newYorkTime(date, USUAL_TIME[category]);
    return scale.xAt(date === firstDay ? Math.max(t, first) : t);
  };

  return markers.flatMap((marker) => {
    if (marker.date < firstDay || marker.date > lastDay) return [];
    const x = position(marker);
    return x === null ? [] : [{ ...marker, x }];
  });
}

export function nearestMarker(markers: PlacedMarker[], x: number, reach: number): PlacedMarker | undefined {
  const [nearest] = [...markers].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
  return nearest && Math.abs(nearest.x - x) <= reach ? nearest : undefined;
}
