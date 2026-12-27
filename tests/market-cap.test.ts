import { describe, expect, it } from 'vitest';
import { marketCapSeries, shareCounts, sharesAt, type ShareFact } from '../src/logic/market-cap';

const fact = (end: string, value: number, filed: string): ShareFact => ({ end, value, filed });

describe('shareCounts', () => {
  it('keeps the first filing of a cover-page count and restates shares before a split', () => {
    const counts = shareCounts(
      [
        fact('2020-07-17', 4_275_634_000, '2020-07-31'),
        fact('2020-07-17', 4_275_634_000, '2020-10-30'),
        fact('2020-10-16', 17_001_802_000, '2020-10-30'),
      ],
      [{ date: '2020-08-31', ratio: 4 }],
    );
    expect(counts).toEqual([
      { from: '2020-07-31', value: 17_102_536_000 },
      { from: '2020-10-30', value: 17_001_802_000 },
    ]);
  });

  it('leaves a count filed after the split unchanged', () => {
    expect(shareCounts([fact('2020-10-16', 17_001_802_000, '2020-10-30')], [{ date: '2020-08-31', ratio: 4 }])).toEqual([
      { from: '2020-10-30', value: 17_001_802_000 },
    ]);
  });
});

describe('marketCapSeries', () => {
  const prices = [
    { t: Date.parse('2026-01-10'), v: 90 },
    { t: Date.parse('2026-02-10'), v: 100 },
    { t: Date.parse('2026-03-10'), v: 120 },
  ];
  const shares = shareCounts([fact('2026-01-31', 10, '2026-02-01')], []);

  it('uses filed shares once they are known, and implied shares before that', () => {
    expect(sharesAt(shares, Date.parse('2026-01-15'))).toBeUndefined();
    expect(marketCapSeries(prices, shares, 8).map(({ v }) => v)).toEqual([720, 1000, 1200]);
  });

  it('pins the last point to the current market cap', () => {
    expect(marketCapSeries(prices, [], 10, 1250).map(({ v }) => v)).toEqual([900, 1000, 1250]);
  });

  it('leaves a gap when neither filed nor implied shares exist', () => {
    expect(marketCapSeries(prices, [], undefined).every((point) => point.v === null)).toBe(true);
  });
});
