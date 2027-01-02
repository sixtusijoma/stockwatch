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

  it('describes earnings with and without a quarter', () => {
    const withQuarter = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-10-29',
        url: 'https://www.sec.gov',
        quarter: { start: '', end: '2026-09-26', value: 2.1, filed: '' },
        yearBefore: { start: '', end: '2025-09-27', value: 1.85, filed: '' },
      },
    });
    expect(withQuarter.title).toBe('Q3 earnings');
    expect(withQuarter.caption).toBe('Q3 earnings · Oct 29');
    expect(withQuarter.figures).toEqual([]);
    expect(withQuarter.caption).not.toMatch(/EPS/);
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
    expect(details.caption).toBe('Q3 earnings · Oct 29');
    expect(details.results).toEqual([]);
    expect(details.figures).toEqual([]);
    expect(details.link?.label).toMatch(/SEC/);
  });

  it('shows a single target rate when the band is one number', () => {
    expect(
      describeEvent({ type: 'fomc', decision: { date: '2026-12-10', range: { lower: 4, upper: 4, change: 0 } } }).figures[0]
        .value,
    ).toBe('4.00%');
  });

  it('puts a revenue beat or miss on the earnings caption, without inventing an estimate', () => {
    const beat = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-11-02',
        url: 'https://www.sec.gov',
        quarter: { start: '', end: '2026-09-26', value: 2.1, filed: '' },
        surprise: { epsActual: 2.1, epsEstimate: 1.98, revenueActual: 114_477_000_000, revenueEstimate: 112_100_000_000 },
      },
    });
    expect(beat.title).toBe('Q3 earnings');
    expect(beat.caption).toBe('Q3 earnings · Nov 2\nBeat · Revenue $114.5B vs $112.1B est.');
    expect(beat.results?.[0]?.[0]).toEqual({ text: 'Beat', tone: 'up' });
    expect(beat.caption).not.toMatch(/EPS/);

    const actualOnly = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-11-02',
        url: 'https://www.sec.gov',
        surprise: { epsActual: 1.5, epsEstimate: 1.6, revenueActual: 90_000_000_000 },
      },
    });
    expect(actualOnly.caption).toBe('Earnings · Nov 2\nRevenue $90.0B');
    expect(actualOnly.results).toEqual([[{ text: 'Revenue $90.0B' }]]);
  });

  it('bases beat or miss on revenue even when EPS missed', () => {
    const details = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-07-22',
        url: 'https://www.sec.gov',
        period: 'Q2',
        quarter: { start: '', end: '2026-06-30', value: 0.33, filed: '' },
        surprise: { epsActual: 0.33, epsEstimate: 0.5424, revenueActual: 28_200_000_000, revenueEstimate: 26_400_000_000 },
      },
    });
    expect(details.title).toBe('Q2 earnings');
    expect(details.caption).toBe('Q2 earnings · Jul 22\nBeat · Revenue $28.2B vs $26.4B est.');
    expect(details.released).toBe('Released Jul 22, 2026');
    expect(details.results).toEqual([
      [{ text: 'Beat', tone: 'up' }, { text: ' · Revenue $28.2B vs $26.4B est.' }],
    ]);
    expect(details.caption).not.toMatch(/EPS|Miss/);
  });

  it('omits a revenue result when there is no estimate, and omits revenue when there is no actual', () => {
    const noEstimate = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-07-22',
        url: 'https://www.sec.gov',
        period: 'Q2',
        surprise: { epsActual: 0.33, epsEstimate: 0.54, revenueActual: 28_200_000_000 },
      },
    });
    expect(noEstimate.caption).toBe('Q2 earnings · Jul 22\nRevenue $28.2B');
    expect(noEstimate.results).toEqual([[{ text: 'Revenue $28.2B' }]]);

    const noRevenue = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-07-22',
        url: 'https://www.sec.gov',
        period: 'Q2',
        surprise: { epsActual: 0.33, epsEstimate: 0.54 },
      },
    });
    expect(noRevenue.caption).toBe('Q2 earnings · Jul 22');
    expect(noRevenue.results).toEqual([]);
  });

  it('marks a revenue miss in red and keeps an in-line result muted', () => {
    const miss = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-07-22',
        url: 'https://www.sec.gov',
        period: 'Q2',
        surprise: { revenueActual: 26_000_000_000, revenueEstimate: 26_400_000_000 },
      },
    });
    expect(miss.results).toEqual([
      [{ text: 'Miss', tone: 'down' }, { text: ' · Revenue $26.0B vs $26.4B est.' }],
    ]);

    const met = describeEvent({
      type: 'earnings',
      earnings: {
        date: '2026-08-26',
        url: 'https://www.sec.gov',
        period: 'Q2',
        quarter: { start: '2026-04-27', end: '2026-07-26', value: 2.46, filed: '', period: 'Q2' },
        surprise: { revenueActual: 46_700_000_000, revenueEstimate: 46_700_000_000 },
      },
    });
    expect(met.caption).toBe('Q2 earnings · Aug 26\nMet · Revenue $46.7B vs $46.7B est.');
    expect(met.results?.[0]?.[0]).toEqual({ text: 'Met', tone: 'muted' });
  });

  it('puts an inflation surprise in front, with hotter in red and cooler in green', () => {
    const hotter = describeEvent({
      type: 'release',
      release: { kind: 'cpi', date: '2026-11-10', period: '2026-10-01', headline: 0.4, detail: 3.7, estimate: 0.3 },
    });
    expect(hotter.caption).toBe('CPI for Oct 2026\nHotter · CPI +0.4% vs +0.3% est.');
    expect(hotter.results).toEqual([[{ text: 'Hotter', tone: 'down' }, { text: ' · CPI +0.4% vs +0.3% est.' }]]);
    expect(hotter.note).toMatch(/Investing\.com/);

    const cooler = describeEvent({
      type: 'release',
      release: { kind: 'ppi', date: '2026-11-13', period: '2026-10-01', headline: 0.3, detail: 6.5, estimate: 0.4 },
    });
    expect(cooler.results?.[0]?.[0]).toEqual({ text: 'Cooler', tone: 'up' });

    const inline = describeEvent({
      type: 'release',
      release: { kind: 'pce', date: '2026-12-23', period: '2026-11-01', headline: 0.2, detail: 3.4, estimate: 0.2 },
    });
    expect(inline.caption).toBe('Core PCE for Nov 2026\nIn line · Core PCE +0.2% vs +0.2% est.');
    expect(inline.results?.[0]?.[0]).toEqual({ text: 'In line', tone: 'muted' });
  });

  it('marks payrolls and GDP as a beat or a miss, and omits a result without a consensus', () => {
    const miss = describeEvent({
      type: 'release',
      release: { kind: 'jobs', date: '2026-12-04', period: '2026-11-01', headline: -6, detail: 4, estimate: 92 },
    });
    expect(miss.caption).toBe('Jobs report for Nov 2026\nMiss · Payrolls −6K vs +92K est.');
    expect(miss.results?.[0]?.[0]).toEqual({ text: 'Miss', tone: 'down' });

    const beat = describeEvent({
      type: 'release',
      release: { kind: 'gdp', date: '2026-10-29', period: '2026-07-01', headline: 3.4, detail: null, estimate: 3.2 },
    });
    expect(beat.caption).toBe('GDP for Q3 2026\nBeat · GDP +3.4% vs +3.2% est.');
    expect(beat.results?.[0]?.[0]).toEqual({ text: 'Beat', tone: 'up' });

    const bare = describeEvent({
      type: 'release',
      release: { kind: 'cpi', date: '2026-12-10', period: '2026-11-01', headline: -0.1, detail: 3.7 },
    });
    expect(bare.caption).toBe('CPI for Nov 2026');
    expect(bare.results).toBeUndefined();
    expect(bare.note).not.toMatch(/Investing/);
  });

  it('compares a Fed decision with the expected rate only when a consensus exists', () => {
    const expected = describeEvent({
      type: 'fomc',
      decision: { date: '2026-12-09', range: { lower: 4, upper: 4.25, change: 0.25 }, expectedUpper: 4.25 },
    });
    expect(expected.caption).toBe('Fed raised 25 bps · 4.00–4.25%\nAs expected · 4.25% vs 4.25% est.');
    expect(expected.results?.[0]?.[0]).toEqual({ text: 'As expected', tone: 'muted' });

    const surprise = describeEvent({
      type: 'fomc',
      decision: { date: '2022-06-15', range: { lower: 1.5, upper: 1.75, change: 0.75 }, expectedUpper: 1.5 },
    });
    expect(surprise.results?.[0]?.[0]).toEqual({ text: 'Higher than expected', tone: 'down' });

    const easier = describeEvent({
      type: 'fomc',
      decision: { date: '2024-09-18', range: { lower: 4.75, upper: 5, change: -0.5 }, expectedUpper: 5.25 },
    });
    expect(easier.results?.[0]?.[0]).toEqual({ text: 'Lower than expected', tone: 'up' });

    const bare = describeEvent({
      type: 'fomc',
      decision: { date: '2026-12-09', range: { lower: 4, upper: 4.25, change: 0.25 } },
    });
    expect(bare.caption).toBe('Fed raised 25 bps · 4.00–4.25%');
    expect(bare.results).toBeUndefined();
  });
});
