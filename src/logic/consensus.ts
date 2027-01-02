export type ConsensusPoint = { date: string; forecast: number };

type InvestingAttr = { timestamp?: unknown; forecast?: unknown };

/** Investing.com chart timestamps are UTC, and these US releases fall on that same calendar day. */
const utcDay = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);

/**
 * Reads economist consensus forecasts from an Investing.com event chart.
 * The chart's actuals are often revised, so only the forecast is kept.
 */
export function parseInvestingConsensus(payload: unknown): ConsensusPoint[] {
  const attr = payload && typeof payload === 'object' && 'attr' in payload ? (payload as { attr: unknown }).attr : null;
  if (!Array.isArray(attr)) return [];
  const points: ConsensusPoint[] = [];
  for (const row of attr as InvestingAttr[]) {
    if (typeof row?.timestamp !== 'number' || typeof row.forecast !== 'number' || !Number.isFinite(row.forecast)) continue;
    points.push({ date: utcDay(row.timestamp), forecast: row.forecast });
  }
  return points;
}

export function consensusByDate(rows: [string, number][]): Map<string, number> {
  return new Map(rows);
}
