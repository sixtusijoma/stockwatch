import { describe, expect, it } from 'vitest';
import { buildScale } from '../src/logic/chart-scale';
import { categoriesFor, earningsMarkers, fomcMarkers, nearestMarker, placeMarkers, releaseMarkers, type PlacedMarker } from '../src/logic/markers';

const cpi = (date: string) => releaseMarkers([{ kind: 'cpi', date, period: '2026-11-01', headline: 0.1, detail: 3 }]);
const at = (iso: string) => ({ t: Date.parse(iso), v: 1 });

describe('placeMarkers', () => {
  const daily = ['2026-12-08T14:30Z', '2026-12-09T14:30Z', '2026-12-10T14:30Z', '2026-12-11T14:30Z'].map(at);
  const place = (points: typeof daily, date: string, intraday: boolean) =>
    placeMarkers(cpi(date), points, buildScale(points, 300), intraday)[0]?.x;

  it('uses the bar of the release day, not the period it covers', () => {
    expect(place(daily, '2026-12-10', false)).toBe(200);
  });

  it('drops releases outside the chart', () => {
    expect(place(daily, '2026-12-07', false)).toBeUndefined();
    expect(place(daily, '2026-12-14', false)).toBeUndefined();
  });

  it('puts an 8:30 AM release at the open of an intraday chart that starts later that day', () => {
    const day = ['2026-12-10T14:30Z', '2026-12-10T17:30Z', '2026-12-10T21:00Z'].map(at);
    expect(place(day, '2026-12-10', true)).toBe(0);
  });

  it('drops an afternoon decision until the chart reaches it', () => {
    const morning = ['2026-12-09T14:30Z', '2026-12-09T15:30Z'].map(at);
    const fomc = [{ ...cpi('2026-12-09')[0], category: 'fomc' as const }];
    expect(placeMarkers(fomc, morning, buildScale(morning, 300), true)).toEqual([]);
  });
});

it('keeps Fed hikes and cuts on the chart and leaves holds off', () => {
  const markers = fomcMarkers([
    { date: '2026-07-29', range: { lower: 3.5, upper: 3.75, change: 0 } },
    { date: '2026-09-16', range: { lower: 3.75, upper: 4, change: 0.25 } },
    { date: '2026-10-28', range: { lower: 3.75, upper: 4, change: 0 } },
    { date: '2025-12-10', range: { lower: 3.5, upper: 3.75, change: -0.25 } },
    { date: '2026-12-10', range: null },
  ]);
  expect(markers.map(({ date }) => date)).toEqual(['2026-09-16', '2025-12-10']);
});

it('offers earnings only for stocks', () => {
  expect(categoriesFor('stock')).toContain('earnings');
  expect(categoriesFor('etf')).not.toContain('earnings');
  expect(categoriesFor('crypto')).not.toContain('earnings');
});

it('puts jobs, GDP and PPI in their own categories', () => {
  const release = (kind: 'jobs' | 'gdp' | 'ppi') =>
    releaseMarkers([{ kind, date: '2026-12-05', period: '2026-11-01', headline: 1, detail: 2 }])[0];
  expect(release('jobs').category).toBe('jobs');
  expect(release('gdp').category).toBe('gdp');
  expect(release('ppi').category).toBe('ppi');
  expect(categoriesFor('stock')).toEqual(['fomc', 'earnings', 'cpi', 'pce', 'jobs', 'gdp', 'ppi']);
  expect(categoriesFor('etf')).toEqual(['fomc', 'cpi', 'pce', 'jobs', 'gdp', 'ppi']);
});

describe('earningsMarkers', () => {
  const quarter = (end: string, value: number) => ({ start: '', end, value, filed: '' });
  const quarters = [quarter('2025-09-27', 1.85), quarter('2025-12-27', 2.4), quarter('2026-06-27', 2.02), quarter('2026-09-26', 2.1)];

  it('pairs a release with the quarter just ended and the one a year before', () => {
    const [marker] = earningsMarkers([{ date: '2026-10-29', url: '' }], quarters, [
      { quarterEnd: '2026-09-30', epsActual: 2.1, epsEstimate: 1.9, revenueActual: 100 },
    ]);
    expect(marker.event).toMatchObject({
      earnings: {
        period: 'Q3',
        quarter: { value: 2.1 },
        yearBefore: { value: 1.85 },
        surprise: { epsEstimate: 1.9, revenueActual: 100 },
      },
    });
  });

  it('leaves EPS out when filings do not have the quarter', () => {
    const [marker] = earningsMarkers([{ date: '2026-04-30', url: '' }], quarters);
    expect(marker.event).toMatchObject({ earnings: { quarter: undefined } });
  });

  it('keeps the earnings line when revenue and the estimate are missing', () => {
    const markers = earningsMarkers([{ date: '2026-10-29', url: 'https://www.sec.gov' }], []);
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({ category: 'earnings', date: '2026-10-29' });
    expect(markers[0].event).toMatchObject({ earnings: { surprise: undefined } });
  });

  it('keeps the fiscal quarter when it differs from the calendar quarter', () => {
    const [marker] = earningsMarkers(
      [{ date: '2026-08-26', url: '' }],
      [{ start: '2026-04-27', end: '2026-07-26', value: 2.46, filed: '', period: 'Q2' }],
    );
    expect(marker.event).toMatchObject({ earnings: { period: 'Q2' } });
  });
});

it('picks the nearest marker within reach', () => {
  const markers = [10, 50].map((x) => ({ x }) as PlacedMarker);
  expect(nearestMarker(markers, 35, 20)?.x).toBe(50);
  expect(nearestMarker(markers, 100, 20)).toBeUndefined();
  expect(nearestMarker([], 0, 20)).toBeUndefined();
});
