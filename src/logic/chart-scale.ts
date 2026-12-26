import type { GapPoint } from './types';

export type ChartScale = {
  /** Horizontal position of each point, by index. */
  xs: number[];
  /** Horizontal position of any moment, or null when the chart does not cover it. */
  xAt: (t: number) => number | null;
  /** Index of the plotted point nearest to a horizontal position. */
  indexAt: (x: number) => number;
};

/**
 * `session` spaces points by clock time across a trading day, so a half-finished day fills half the
 * width. Without it, points are evenly spaced, which closes up nights and weekends.
 */
export function buildScale(points: GapPoint[], width: number, session?: { start: number; end: number }): ChartScale {
  const last = points.length - 1;
  const xs = points.map((point, i) =>
    session
      ? (width * (point.t - session.start)) / (session.end - session.start)
      : (width * i) / Math.max(1, last),
  );

  const xAt = (t: number) => {
    if (t < points[0].t || t > points[last].t) return null;
    const right = points.findIndex((point) => point.t >= t);
    if (right === 0) return xs[0];
    const left = right - 1;
    const share = (t - points[left].t) / (points[right].t - points[left].t);
    return xs[left] + share * (xs[right] - xs[left]);
  };

  const indexAt = (x: number) => {
    let nearest = -1;
    points.forEach((point, i) => {
      if (point.v === null) return;
      if (nearest === -1 || Math.abs(xs[i] - x) < Math.abs(xs[nearest] - x)) nearest = i;
    });
    return nearest;
  };

  return { xs, xAt, indexAt };
}

export type Range = { min: number; max: number };

export function valueRange(values: (number | null)[]): Range {
  const known = values.filter((value) => value !== null);
  const min = Math.min(...known);
  const max = Math.max(...known);
  return min === max ? { min: min - 1, max: max + 1 } : { min, max };
}

export const yIn = (range: Range, top: number, bottom: number) => (value: number) =>
  bottom - ((value - range.min) / (range.max - range.min)) * (bottom - top);

/** SVG path that lifts the pen over gaps. */
export function linePath(points: { x: number; y: number | null }[]): string {
  let path = '';
  let penDown = false;
  for (const { x, y } of points) {
    if (y === null) {
      penDown = false;
      continue;
    }
    path += `${penDown ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    penDown = true;
  }
  return path;
}
