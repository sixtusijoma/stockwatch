import { afterEach, expect, it, vi } from 'vitest';
import consensus from '../src/data/macro-consensus.json';
import history from '../src/data/macro-history.json';
import { loadRateDecisions, loadReleases } from '../src/data/macro';
import { consensusByDate, parseInvestingConsensus } from '../src/logic/consensus';

afterEach(() => vi.unstubAllGlobals());

it('reads Investing.com forecasts and skips rows with no consensus', () => {
  expect(
    parseInvestingConsensus({
      attr: [
        { timestamp: Date.parse('2026-12-10T13:30:00Z'), actual: -0.1, forecast: -0.1 },
        { timestamp: Date.parse('2026-11-10T13:30:00Z'), actual: 0.4, forecast: null },
        { timestamp: '2026-10-14', forecast: 0.3 },
      ],
    }),
  ).toEqual([{ date: '2026-12-10', forecast: -0.1 }]);
  expect(parseInvestingConsensus({})).toEqual([]);
});

it('ships a consensus only for release dates the app already has', () => {
  for (const kind of ['cpi', 'pce', 'jobs', 'gdp', 'ppi', 'fomc'] as const) {
    const dates = new Set((history[kind] as [string, ...unknown[]][]).map(([date]) => date));
    const rows = consensus[kind] as [string, number][];
    expect(rows.length).toBeGreaterThan(100);
    for (const [date, forecast] of rows) {
      expect(dates.has(date), `${kind} ${date}`).toBe(true);
      expect(Number.isFinite(forecast)).toBe(true);
    }
  }
  expect(consensusByDate(consensus.jobs as [string, number][]).get('2026-12-04')).toBe(92);
  expect(consensusByDate(consensus.cpi as [string, number][]).get('2026-11-10')).toBe(0.3);
  expect(consensusByDate(consensus.fomc as [string, number][]).get('2022-06-15')).toBe(1.5);
});

it('keeps shipped consensus when Investing.com cannot be read', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('blocked', { status: 403 })),
  );
  const cpi = await loadReleases('cpi');
  expect(cpi.at(-1)).toMatchObject({ date: '2026-12-10', headline: -0.1, estimate: -0.1 });
  const jobs = await loadReleases('jobs');
  expect(jobs.at(-1)).toMatchObject({ date: '2026-12-04', headline: -6, estimate: 92 });
  const delayed = cpi.find((release) => release.date === '2025-12-18');
  expect(delayed?.headline).toBeNull();
  expect(delayed?.estimate).toBeUndefined();
  const fed = await loadRateDecisions();
  expect(fed.at(-1)).toMatchObject({ date: '2026-12-09', expectedUpper: 4.25 });
  expect(fed.find((decision) => decision.date === '2020-03-15')?.expectedUpper).toBeUndefined();
});

it('prefers a newer Investing.com forecast when the chart downloads', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('events_charts/us/69.json')) {
        return new Response(
          JSON.stringify({ attr: [{ timestamp: Date.parse('2026-12-10T13:30:00Z'), forecast: -0.2 }] }),
          { status: 200 },
        );
      }
      return new Response('missing', { status: 404 });
    }),
  );
  const cpi = await loadReleases('cpi');
  expect(cpi.at(-1)?.estimate).toBe(-0.2);
});
