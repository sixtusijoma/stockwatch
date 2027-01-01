import { describe, expect, it } from 'vitest';
import { peSeries, quarterlyEps, trailingEps, trailingEpsAt, type EpsFact } from '../src/logic/pe';

const fact = (start: string, end: string, value: number, filed: string): EpsFact => ({ start, end, value, filed });

/** Apple's fiscal 2026 as filed with the SEC: three 10-Qs, year-to-date figures, then the 10-K. */
const APPLE_2026 = [
  fact('2025-09-28', '2025-12-27', 2.84, '2026-01-30'),
  fact('2025-09-28', '2026-03-28', 4.85, '2026-05-01'),
  fact('2025-12-28', '2026-03-28', 2.01, '2026-05-01'),
  fact('2025-09-28', '2026-06-27', 6.88, '2026-07-31'),
  fact('2026-03-29', '2026-06-27', 2.02, '2026-07-31'),
  fact('2025-09-28', '2026-09-26', 8.98, '2026-11-03'),
];

describe('fiscal Q4', () => {
  it('is the full year less the three reported quarters', () => {
    const q4 = quarterlyEps(APPLE_2026, []).at(-1)!;
    expect(q4).toMatchObject({ start: '2026-06-28', end: '2026-09-26', filed: '2026-11-03', period: 'Q4' });
    expect(q4.value).toBeCloseTo(2.11);
  });

  it('is not derived when the company reports it', () => {
    const reported = fact('2026-06-28', '2026-09-26', 2.12, '2026-11-03');
    const quarters = quarterlyEps([...APPLE_2026, reported], []);
    expect(quarters).toHaveLength(4);
    expect(quarters.at(-1)!.value).toBe(2.12);
  });

  it('is not guessed when a quarter is missing', () => {
    const withoutQ2 = APPLE_2026.filter((entry) => entry.start !== '2025-12-28');
    expect(quarterlyEps(withoutQ2, []).map((quarter) => quarter.end)).toEqual(['2025-12-27', '2026-06-27']);
  });

  it('ignores year-to-date figures', () => {
    expect(quarterlyEps(APPLE_2026, [])).toHaveLength(4);
  });
});

describe('splits', () => {
  const beforeSplit = fact('2024-01-29', '2024-04-28', 5.98, '2024-05-29');
  const afterSplit = fact('2024-04-29', '2024-07-28', 0.67, '2024-08-28');
  const split = { date: '2024-06-10', ratio: 10 };

  it('restates only EPS filed before the split', () => {
    const quarters = quarterlyEps([beforeSplit, afterSplit], [split]);
    expect(quarters[0].value).toBeCloseTo(0.598);
    expect(quarters[1].value).toBe(0.67);
  });

  it('prefers the first filing over a later restated comparative', () => {
    const comparative = { ...beforeSplit, value: 0.6, filed: '2025-05-28' };
    const [quarter] = quarterlyEps([comparative, beforeSplit], [split]);
    expect(quarter).toMatchObject({ filed: '2024-05-29' });
    expect(quarter.value).toBeCloseTo(0.598);
  });

  it('compounds several splits, including reverse splits', () => {
    const splits = [split, { date: '2025-01-10', ratio: 0.5 }];
    expect(quarterlyEps([beforeSplit], splits)[0].value).toBeCloseTo(1.196);
  });

  it('adjusts a year that straddles a split before deriving Q4', () => {
    const facts = [
      fact('2024-01-01', '2024-03-31', 4, '2024-05-01'),
      fact('2024-04-01', '2024-06-30', 0.4, '2024-08-01'),
      fact('2024-07-01', '2024-09-30', 0.4, '2024-11-01'),
      fact('2024-01-01', '2024-12-31', 1.7, '2025-02-01'),
    ];
    expect(quarterlyEps(facts, [split]).at(-1)!.value).toBeCloseTo(0.5);
  });
});

describe('trailing EPS', () => {
  const trailing = trailingEps(quarterlyEps(APPLE_2026, []));

  it('equals the fiscal year once Q4 is filed', () => {
    expect(trailing).toHaveLength(1);
    expect(trailing[0]).toMatchObject({ from: '2026-11-03', quarterEnd: '2026-09-26' });
    expect(trailing[0].value).toBeCloseTo(8.98);
  });

  it('is unknown before the filing that completes it', () => {
    expect(trailingEpsAt(trailing, Date.parse('2026-11-02'))).toBeUndefined();
    expect(trailingEpsAt(trailing, Date.parse('2026-11-03'))).toBeDefined();
  });

  it('expires when a company stops filing', () => {
    expect(trailingEpsAt(trailing, Date.parse('2027-11-03'))).toBeUndefined();
  });

  it('does not bridge a missing quarter', () => {
    const quarters = [
      { start: '2025-01-01', end: '2025-03-31', value: 1, filed: '2025-05-01' },
      { start: '2025-04-01', end: '2025-06-30', value: 1, filed: '2025-08-01' },
      { start: '2025-10-01', end: '2025-12-31', value: 1, filed: '2026-02-01' },
      { start: '2026-01-01', end: '2026-03-31', value: 1, filed: '2026-05-01' },
    ];
    expect(trailingEps(quarters)).toEqual([]);
  });
});

describe('P/E series', () => {
  const price = (day: string, v: number) => ({ t: Date.parse(day), v });

  it('divides each price by the EPS known that day', () => {
    const trailing = [
      { from: '2026-05-01', quarterEnd: '2026-03-31', value: 4 },
      { from: '2026-08-01', quarterEnd: '2026-06-30', value: 5 },
    ];
    const series = peSeries([price('2026-04-30', 100), price('2026-07-31', 100), price('2026-08-01', 100)], trailing);
    expect(series.map((point) => point.v)).toEqual([null, 25, 20]);
  });

  it('has no value while trailing earnings are negative', () => {
    const series = peSeries([price('2026-06-01', 10)], [{ from: '2026-05-01', quarterEnd: '2026-03-31', value: -2 }]);
    expect(series[0].v).toBeNull();
  });
});
