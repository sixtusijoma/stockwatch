import { describe, expect, it } from 'vitest';
import history from '../src/data/macro-history.json';
import {
  fedMove,
  keepRealReleases,
  parseFomcCalendar,
  parseFredCsv,
  parseReleaseDates,
  readRateDecision,
  readRelease,
} from '../src/logic/macro';

describe('release dates', () => {
  it('reads only the dates listed after the preamble', () => {
    const text = 'Release: Consumer Price Index\nUpdated 2026-12-10 today\n\nRelease Dates:\n----------\n2026-11-10\n2026-12-10\n';
    expect(parseReleaseDates(text)).toEqual(['2026-11-10', '2026-12-10']);
  });

  it('drops days that only revised seasonal factors', () => {
    const vintages = [
      { date: '2024-01-11', period: '2023-12-01', level: 1 },
      { date: '2024-02-09', period: '2023-12-01', level: 1.1 },
      { date: '2024-02-13', period: '2024-01-01', level: 1.2 },
    ];
    expect(keepRealReleases('cpi', vintages).map(({ date }) => date)).toEqual(['2024-01-11', '2024-02-13']);
  });

  it('keeps the three GDP estimates of a quarter but not later annual updates', () => {
    const vintages = [
      { date: '2024-07-25', period: '2024-04-01', level: 1 },
      { date: '2024-08-29', period: '2024-04-01', level: 2 },
      { date: '2024-09-26', period: '2024-04-01', level: 3 },
      { date: '2024-10-02', period: '2024-04-01', level: 4 },
      { date: '2024-10-30', period: '2024-07-01', level: 5 },
    ];
    expect(keepRealReleases('gdp', vintages).map(({ date }) => date)).not.toContain('2024-10-02');
    expect(keepRealReleases('gdp', vintages)).toHaveLength(4);
  });

  it('ships a history where every release comes after the period it measures', () => {
    for (const kind of ['cpi', 'pce', 'jobs', 'gdp', 'ppi'] as const) {
      const rows = history[kind] as [string, string, number | null, number | null][];
      expect(rows.length).toBeGreaterThan(100);
      for (const [date, period] of rows) expect(date > period, `${kind} ${date}`).toBe(true);
      expect(rows.map(([date]) => date)).toEqual(rows.map(([date]) => date).toSorted());
    }
  });
});

describe('published figures', () => {
  // CPI as published on December 18, 2025, after the October survey was cancelled.
  const [cpi] = parseFredCsv(
    'observation_date,CPIAUCSL_20251218\n2024-11-01,316.4\n2025-09-01,324.368\n2025-10-01,\n2025-11-01,325.031\n',
  );

  it('leaves the monthly change unknown when the month before was never published', () => {
    expect(readRelease('cpi', '2025-12-18', cpi, cpi)).toEqual({
      kind: 'cpi',
      date: '2025-12-18',
      period: '2025-11-01',
      headline: null,
      detail: 2.7,
    });
  });

  it('reports payrolls as a change and unemployment as a level', () => {
    const [payrolls] = parseFredCsv('d,PAYEMS\n2026-10-01,159000\n2026-11-01,158994\n');
    const [rate] = parseFredCsv('d,UNRATE\n2026-10-01,4.1\n2026-11-01,4.0\n');
    expect(readRelease('jobs', '2026-12-04', payrolls, rate)).toMatchObject({ headline: -6, detail: 4 });
  });

  it('annualizes quarterly GDP growth', () => {
    const [gdp] = parseFredCsv('d,GDPC1\n2026-04-01,100\n2026-07-01,101\n');
    expect(readRelease('gdp', '2026-10-29', gdp, gdp).headline).toBe(4.1);
  });

  it('leaves payrolls and GDP unknown without an earlier period', () => {
    const [payrolls] = parseFredCsv('d,PAYEMS\n2026-11-01,158994\n');
    const [rate] = parseFredCsv('d,UNRATE\n2026-11-01,4.0\n');
    expect(readRelease('jobs', '2026-12-04', payrolls, rate).headline).toBeNull();
    const [gdp] = parseFredCsv('d,GDPC1\n2026-07-01,101\n');
    expect(readRelease('gdp', '2026-10-29', gdp, gdp).headline).toBeNull();
    const [ppi] = parseFredCsv('d,PPI\n2025-11-01,100\n2026-11-01,110\n');
    expect(readRelease('ppi', '2026-12-11', ppi, ppi).detail).toBe(10);
    const [pce] = parseFredCsv('d,PCE\n2026-10-01,100\n2026-11-01,101\n');
    expect(readRelease('pce', '2026-12-20', pce, pce).headline).toBe(1);
  });
});

describe('FOMC decisions', () => {
  it('takes meeting statements and skips other statements', () => {
    const html = `
      <a href="/newsevents/pressreleases/monetary20250822a.htm">Statement on Longer-Run Goals</a>
      <strong>Statement:</strong><br> <a href="/monetarypolicy/files/monetary20250917a1.pdf">PDF</a>
      <a href="/newsevents/pressreleases/monetary20250917a.htm">HTML</a>`;
    expect(parseFomcCalendar(html)).toEqual(['2025-09-17']);
  });

  const [upper, lower] = parseFredCsv(
    'd,U,L\n2025-09-16,4.5,4.25\n2025-09-17,4.5,4.25\n2025-09-18,4.25,4.0\n',
  );

  it('compares the range before the meeting with the one in effect the next day', () => {
    expect(readRateDecision('2025-09-17', upper, lower).range).toEqual({ upper: 4.25, lower: 4, change: -0.25 });
  });

  it('has no range until the new one is published', () => {
    expect(readRateDecision('2025-09-18', upper, lower).range).toBeNull();
  });

  it('calls a rise a hike, a drop a cut, and no change a hold', () => {
    expect(fedMove({ date: '2026-09-16', range: { lower: 3.75, upper: 4, change: 0.25 } })).toBe('hike');
    expect(fedMove({ date: '2025-09-17', range: { lower: 4, upper: 4.25, change: -0.25 } })).toBe('cut');
    expect(fedMove({ date: '2026-01-28', range: { lower: 3.5, upper: 3.75, change: 0 } })).toBe('hold');
    expect(fedMove({ date: '2026-12-10', range: null })).toBe('hold');
  });
});
