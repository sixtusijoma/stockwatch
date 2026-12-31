import { describe, expect, it } from 'vitest';
import { describeEvent } from '../src/ui/event-text';

describe('describeEvent', () => {
  it('describes a held, a hike and a cut', () => {
    expect(describeEvent({ type: 'fomc', decision: { date: '2026-12-10', range: { lower: 3.5, upper: 3.75, change: 0 } } }).title).toBe(
      'Fed held rates · 3.50–3.75%',
    );
    expect(
      describeEvent({ type: 'fomc', decision: { date: '2026-12-10', range: { lower: 3.75, upper: 4, change: 0.25 } } }).title,
    ).toBe('Fed raised 25 bps · 3.75–4.00%');
    expect(
      describeEvent({ type: 'fomc', decision: { date: '2026-12-10', range: { lower: 3.25, upper: 3.5, change: -0.25 } } }).title,
    ).toBe('Fed cut 25 bps · 3.25–3.50%');
  });

  it('notes when the new target rate is not out yet', () => {
    expect(describeEvent({ type: 'fomc', decision: { date: '2026-12-10', range: null } }).note).toMatch(/next day/);
  });

  it('describes earnings with and without EPS', () => {
    const withEps = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-10-29',
        url: 'https://www.sec.gov',
        quarter: { start: '', end: '2026-09-26', value: 2.1, filed: '' },
        yearBefore: { start: '', end: '2025-09-27', value: 1.85, filed: '' },
      },
    });
    expect(withEps.figures).toHaveLength(2);
    expect(describeEvent({ type: 'earnings', earnings: { date: '2026-04-30', url: 'https://www.sec.gov' } }).figures).toEqual([]);
  });

  it('describes jobs, GDP and inflation releases, including missing comparisons', () => {
    expect(
      describeEvent({
        type: 'release',
        release: { kind: 'jobs', date: '2026-12-05', period: '2026-11-01', headline: 120, detail: 4.1 },
      }).figures[0].label,
    ).toBe('payrolls on the month');
    expect(
      describeEvent({
        type: 'release',
        release: { kind: 'gdp', date: '2026-12-20', period: '2026-07-01', headline: 2.1, detail: null },
      }).figures,
    ).toHaveLength(1);
    expect(
      describeEvent({
        type: 'release',
        release: { kind: 'cpi', date: '2026-12-10', period: '2026-11-01', headline: null, detail: 3 },
      }).note,
    ).toMatch(/n\/a/);
    expect(
      describeEvent({
        type: 'release',
        release: { kind: 'ppi', date: '2026-12-11', period: '2026-11-01', headline: 0.2, detail: 2.4 },
      }).title,
    ).toMatch(/PPI/);
    expect(
      describeEvent({
        type: 'release',
        release: { kind: 'jobs', date: '2026-12-05', period: '2026-11-01', headline: null, detail: null },
      }).figures.map(({ value }) => value),
    ).toEqual(['n/a', 'n/a']);
    expect(
      describeEvent({
        type: 'release',
        release: { kind: 'jobs', date: '2026-12-05', period: '2026-11-01', headline: -40, detail: 4.2 },
      }).figures[0].value,
    ).toBe('−40K');
    expect(
      describeEvent({
        type: 'release',
        release: { kind: 'pce', date: '2026-12-20', period: '2026-11-01', headline: 0, detail: 2.5 },
      }).figures[0].value,
    ).toBe('0.0%');
    expect(
      describeEvent({
        type: 'release',
        release: { kind: 'gdp', date: '2026-12-20', period: '2026-07-01', headline: null, detail: null },
      }).note,
    ).toMatch(/n\/a/);
  });

  it('describes earnings that have a quarter but no year-earlier figure', () => {
    const details = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-10-29',
        url: 'https://www.sec.gov',
        quarter: { start: '', end: '2026-09-26', value: 2.1, filed: '' },
      },
    });
    expect(details.figures).toHaveLength(1);
    expect(details.link?.label).toMatch(/SEC/);
  });

  it('shows a single target rate when the band is one number', () => {
    expect(
      describeEvent({ type: 'fomc', decision: { date: '2026-12-10', range: { lower: 4, upper: 4, change: 0 } } }).figures[0]
        .value,
    ).toBe('4.00%');
  });

  it('puts beat or miss and revenue on the earnings caption, without inventing an estimate', () => {
    const beat = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-11-02',
        url: 'https://www.sec.gov',
        quarter: { start: '', end: '2026-09-26', value: 2.1, filed: '' },
        surprise: { epsActual: 2.1, epsEstimate: 1.98, revenueActual: 114_477_000_000, revenueEstimate: 112_100_000_000 },
      },
    });
    expect(beat.title).toBe('EPS Beat · Quarterly results');
    expect(beat.caption).toBe('EPS Beat · $114.5B vs $112.1B est.');
    expect(beat.figures.map(({ label }) => label)).toContain('revenue estimate');

    const actualOnly = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-11-02',
        url: 'https://www.sec.gov',
        surprise: { epsActual: 1.5, epsEstimate: 1.6, revenueActual: 90_000_000_000 },
      },
    });
    expect(actualOnly.caption).toBe('EPS Miss · $90.0B');
    expect(actualOnly.figures.some(({ label }) => label === 'revenue estimate')).toBe(false);
  });

  it('labels an EPS miss even when revenue beats the estimate', () => {
    const details = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-07-22',
        url: 'https://www.sec.gov',
        quarter: { start: '', end: '2026-06-30', value: 0.33, filed: '' },
        surprise: { epsActual: 0.33, epsEstimate: 0.5424, revenueActual: 28_200_000_000, revenueEstimate: 26_400_000_000 },
      },
    });
    expect(details.title).toBe('EPS Miss · Quarterly results');
    expect(details.caption).toBe('EPS Miss · $28.2B vs $26.4B est.');
    expect(details.released).toBe('Released Jul 22, 2026');
    expect(details.figures).toEqual(
      expect.arrayContaining([
        { value: 'Miss', label: 'vs EPS estimate' },
        { value: '$28.2B', label: 'revenue' },
        { value: '$26.4B', label: 'revenue estimate' },
      ]),
    );
  });
});
