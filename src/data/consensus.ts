import { consensusByDate, parseInvestingConsensus } from '../logic/consensus';
import type { ReleaseKind } from '../logic/macro';
import { HttpError, route } from './http';
import shipped from './macro-consensus.json';

/** Investing.com event ids for the headline series the chart already shows. */
const EVENT_IDS: Record<ReleaseKind | 'fomc', number> = {
  cpi: 69,
  pce: 61,
  jobs: 227,
  gdp: 375,
  ppi: 238,
  fomc: 168,
};

type ConsensusKind = keyof typeof EVENT_IDS;
type ConsensusRow = [date: string, forecast: number];

/**
 * Consensus forecasts from Investing.com. The chart actuals on that feed are often revised,
 * so the app compares its own first-release figure with this forecast.
 * A failed download keeps the forecasts shipped with the app.
 */
export async function loadConsensus(kind: ConsensusKind): Promise<Map<string, number>> {
  const forecasts = consensusByDate(shipped[kind] as ConsensusRow[]);
  try {
    const url = `https://sbcharts.investing.com/events_charts/us/${EVENT_IDS[kind]}.json`;
    const response = await fetch(route(url));
    if (!response.ok) throw new HttpError(response.status, url);
    const live = parseInvestingConsensus(await response.json());
    for (const point of live) forecasts.set(point.date, point.forecast);
  } catch {
    // The shipped table still covers releases already in the app.
  }
  return forecasts;
}
