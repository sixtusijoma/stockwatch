import type { Observations } from './macro';
import type { Loadable, Point } from './types';

const ECONOMIES = ['US', 'Euro area', 'Japan', 'China'] as const;
export type Economy = (typeof ECONOMIES)[number];

/** Monthly M2 in trillions of local currency, keyed by the first day of the month. */
export type LocalM2 = Record<Economy, Observations>;

export type FxRates = { usdPerEuro: Observations; yenPerUsd: Observations; yuanPerUsd: Observations };

export type Coverage = { economy: Economy; from: string; to: string; latestUsd: number };

export type GlobalM2 = {
  /** Total in trillions of US dollars, placed at the end of each month. */
  points: Point[];
  coverage: Coverage[];
};

const endOfMonth = (month: string) => {
  const date = new Date(month);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0);
};

/**
 * Adds up the economies in dollars at each month's average exchange rate. Only months that every
 * economy reports are included, so the total never jumps because a country dropped out.
 */
export function buildGlobalM2(local: LocalM2, fx: FxRates): GlobalM2 {
  const toUsd: Record<Economy, (amount: number, month: string) => number | undefined> = {
    US: (amount) => amount,
    'Euro area': (amount, month) => multiply(amount, fx.usdPerEuro.get(month)),
    Japan: (amount, month) => divide(amount, fx.yenPerUsd.get(month)),
    China: (amount, month) => divide(amount, fx.yuanPerUsd.get(month)),
  };

  const usd = Object.fromEntries(
    ECONOMIES.map((economy) => {
      const converted = [...local[economy]].flatMap(([month, amount]): [string, number][] => {
        const value = toUsd[economy](amount, month);
        return value === undefined ? [] : [[month, value]];
      });
      return [economy, new Map(converted.sort(([a], [b]) => a.localeCompare(b)))];
    }),
  ) as LocalM2;

  const months = [...usd.US.keys()].filter((month) => ECONOMIES.every((economy) => usd[economy].has(month)));
  const points = months.map((month) => ({
    t: endOfMonth(month),
    v: ECONOMIES.reduce((sum, economy) => sum + usd[economy].get(month)!, 0),
  }));

  const coverage = ECONOMIES.map((economy) => {
    const reported = [...usd[economy].keys()];
    const to = reported[reported.length - 1];
    return { economy, from: reported[0], to, latestUsd: usd[economy].get(to)! };
  });
  return { points, coverage };
}

const multiply = (amount: number, rate: number | undefined) => (rate === undefined ? undefined : amount * rate);
const divide = (amount: number, rate: number | undefined) => (rate === undefined ? undefined : amount / rate);

/** What the M2 line on the chart is doing while it is switched on. */
export type M2Overlay = { kind: 'loading' } | { kind: 'failed' } | { kind: 'too-short' } | { kind: 'ready'; points: Point[] };

const MIN_MONTHS = 4;

/**
 * Cuts M2 to the chart's window. M2 is monthly, and two or three readings would stretch a tiny change
 * across the whole height of the chart, so shorter windows get an explanation instead of a line.
 */
export function m2Overlay(m2: Loadable<GlobalM2>, start: number, end: number): M2Overlay {
  if (m2.data === undefined) return m2.status === 'error' ? { kind: 'failed' } : { kind: 'loading' };
  const points = m2.data.points.filter((point) => point.t >= start && point.t <= end);
  return points.length < MIN_MONTHS ? { kind: 'too-short' } : { kind: 'ready', points };
}

export function m2At(points: Point[], t: number): number | null {
  const right = points.findIndex((point) => point.t >= t);
  if (right === -1 || t < points[0].t) return null;
  if (right === 0) return points[0].v;
  const [a, b] = [points[right - 1], points[right]];
  return a.v + ((t - a.t) / (b.t - a.t)) * (b.v - a.v);
}
