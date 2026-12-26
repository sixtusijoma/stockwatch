import { formatDate, formatDateTime, formatDay, formatMonth, formatTime, newYorkDay } from './format';
import type { Quote, Timeframe } from './types';

const PERIODS: Record<Exclude<Timeframe, '1D'>, string> = {
  '1W': 'Past week',
  '1M': 'Past month',
  '3M': 'Past 3 months',
  YTD: 'Year to date',
  '1Y': 'Past year',
  '5Y': 'Past 5 years',
  ALL: 'All time',
};

/** Names the span a change covers. "Today" is only for a session that traded today. */
export function periodLabel(timeframe: Timeframe, { kind, at }: Pick<Quote, 'kind' | 'at'>, now = Date.now()): string {
  if (timeframe !== '1D') return PERIODS[timeframe];
  if (kind === 'crypto' || kind === 'currency') return 'Past 24 hours';
  const day = newYorkDay(at);
  return day === newYorkDay(now) ? 'Today' : `On ${formatDay(day)}`;
}

/** Date of a charted point, as precise as the chart's bars. */
export function pointLabel(timeframe: Timeframe, t: number): string {
  if (timeframe === '1D') return formatTime(t);
  if (timeframe === '1W' || timeframe === '1M') return formatDateTime(t);
  return timeframe === 'ALL' ? formatMonth(new Date(t).toISOString()) : formatDate(t, 'UTC');
}
