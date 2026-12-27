import type { GapPoint, Point, Split } from './types';

/** Shares outstanding as a company reported them on a 10-Q or 10-K cover. */
export type ShareFact = { end: string; value: number; filed: string };

/** Split-adjusted shares, known to the market from the day `from`. */
export type ShareCount = { from: string; value: number };

const splitRatio = (splits: Split[], filed: string) =>
  splits.filter((split) => split.date > filed).reduce((product, split) => product * split.ratio, 1);

/** Later filings repeat old cover-page counts; the first filing is what the market saw at the time. */
function firstReported(facts: ShareFact[]): ShareFact[] {
  const byEnd = new Map<string, ShareFact>();
  for (const fact of facts) {
    const seen = byEnd.get(fact.end);
    if (!seen || fact.filed < seen.filed) byEnd.set(fact.end, fact);
  }
  return [...byEnd.values()];
}

/** Split-adjusted shares outstanding, matching Yahoo’s split-adjusted prices. */
export function shareCounts(facts: ShareFact[], splits: Split[]): ShareCount[] {
  return firstReported(facts)
    .map((fact) => ({ from: fact.filed, end: fact.end, value: fact.value * splitRatio(splits, fact.filed) }))
    .sort((a, b) => a.from.localeCompare(b.from) || a.end.localeCompare(b.end))
    .map(({ from, value }) => ({ from, value }));
}

export function sharesAt(shares: ShareCount[], t: number): number | undefined {
  return shares.findLast((entry) => Date.parse(entry.from) <= t)?.value;
}

/**
 * Market cap at each price. Filed share counts are used when they exist; otherwise `implied`
 * shares keep the series in step with the current cap. The last point is pinned to `current`
 * so it matches the quote.
 */
export function marketCapSeries(
  prices: Point[],
  shares: ShareCount[],
  implied: number | undefined,
  current?: number,
): GapPoint[] {
  const points = prices.map(({ t, v }) => {
    const count = sharesAt(shares, t) ?? implied;
    return { t, v: count && count > 0 ? count * v : null };
  });
  const last = points.at(-1);
  if (current && current > 0 && last && last.v !== null) points[points.length - 1] = { ...last, v: current };
  return points;
}
