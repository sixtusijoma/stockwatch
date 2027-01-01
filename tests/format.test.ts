import { describe, expect, it } from 'vitest';
import {
  formatChange,
  formatDateTime,
  fiscalQuarter,
  formatDay,
  formatMarketCap,
  formatMarketCapChange,
  formatPercent,
  formatPrice,
  formatQuarter,
  formatQuote,
  formatRateRange,
  formatRatio,
  formatRevenue,
  formatRevenueLine,
  formatShortDay,
  formatTime,
  newYorkDay,
  newYorkTime,
} from '../src/logic/format';

describe('12-hour time', () => {
  const at = (iso: string) => formatTime(Date.parse(iso), 'UTC');

  it('shows midnight and noon as 12, not 0', () => {
    expect(at('2026-12-26T00:05:00Z')).toBe('12:05 AM');
    expect(at('2026-12-26T12:00:00Z')).toBe('12:00 PM');
  });

  it('switches to PM without 24-hour values', () => {
    expect(at('2026-12-26T11:59:00Z')).toBe('11:59 AM');
    expect(at('2026-12-26T13:07:00Z')).toBe('1:07 PM');
    expect(at('2026-12-26T23:59:00Z')).toBe('11:59 PM');
  });

  it('follows daylight saving in New York', () => {
    expect(formatTime(Date.parse('2026-07-01T20:00:00Z'), 'America/New_York')).toBe('4:00 PM');
    expect(formatTime(Date.parse('2026-12-01T21:00:00Z'), 'America/New_York')).toBe('4:00 PM');
  });

  it('combines date and time', () => {
    expect(formatDateTime(Date.parse('2026-12-24T18:00:01Z'), 'America/New_York')).toBe('Dec 24, 2026, 1:00 PM');
  });
});

describe('dates', () => {
  it('keeps a release date on its own calendar day', () => {
    expect(formatDay('2026-12-10')).toBe('Dec 10, 2026');
  });

  it('reads the New York calendar day from a moment', () => {
    expect(newYorkDay(Date.parse('2026-12-27T03:00:00Z'))).toBe('2026-12-26');
  });

  it('names quarters', () => {
    expect(formatQuarter('2026-07-01')).toBe('Q3 2026');
  });

  it('keeps a compact earnings date and prefers the fiscal quarter', () => {
    expect(formatShortDay('2026-07-22')).toBe('Jul 22');
    expect(fiscalQuarter('Q2', '2026-07-26')).toBe('Q2');
    expect(fiscalQuarter(undefined, '2026-06-30')).toBe('Q2');
    expect(fiscalQuarter(undefined, undefined)).toBeUndefined();
  });
});

describe('prices', () => {
  it('uses cents above a dollar and significant digits below it', () => {
    expect(formatPrice(3646.7)).toBe('$3,646.70');
    expect(formatPrice(0.09015)).toBe('$0.09015');
    expect(formatPrice(0.00000316)).toBe('$0.000003160');
  });

  it('gives a change the precision of its price', () => {
    expect(formatChange(-0.0021, 0.8137)).toBe('−$0.0021');
    expect(formatChange(3.24, 345.67)).toBe('+$3.24');
  });

  it('signs percentages', () => {
    expect(formatPercent(7.312)).toBe('+7.31%');
    expect(formatPercent(-0.5)).toBe('−0.50%');
  });

  it('drops the decimal on a P/E of 100 or more, and prices zero in cents', () => {
    expect(formatRatio(100)).toBe('100x');
    expect(formatRatio(32.69)).toBe('32.7x');
    expect(formatPrice(0)).toBe('$0.00');
  });

  it('formats indexes, yields, FX and revenue without forcing a stock price', () => {
    expect(formatQuote('index', 7430.93)).toBe('7,430.93');
    expect(formatQuote('index', 5.028)).toBe('5.028');
    expect(formatQuote('currency', 1.0704)).toBe('1.0704');
    expect(formatQuote('stock', 345.67)).toBe('$345.67');
    expect(formatQuote('crypto', 0.031986, { symbol: 'ETH-BTC', currency: 'BTC' })).toBe('0.031986');
    expect(formatQuote('crypto', 0.031986, { symbol: 'ETH-BTC' })).toBe('0.031986');
    expect(formatChange(0.000083, 0.031986, { symbol: 'ETH-BTC', currency: 'BTC' })).toBe('+0.000083');
    expect(formatChange(-0.000083, 0.031986, { symbol: 'ETH-BTC' })).toBe('−0.000083');
    expect(formatQuote('crypto', 1584.43, { symbol: 'ETH-USD', currency: 'USD' })).toBe('$1,584.43');
    expect(formatRateRange(3.5, 3.75)).toBe('3.50–3.75%');
    expect(formatRateRange(4, 4)).toBe('4.00%');
    expect(formatRevenue(114_477_000_000)).toBe('$114.5B');
    expect(formatRevenue(109_417_000_000)).toBe('$109.4B');
    expect(formatRevenue(842_000_000)).toBe('$842.0M');
    expect(formatRevenue(1_240_000_000_000)).toBe('$1.24T');
    expect(formatRevenue(45_200_000)).toBe('$45.2M');
    expect(formatRevenueLine(109_417_000_000, 109_038_899_900)).toBe('$109.4B vs $109.0B est.');
    expect(formatMarketCap(3.45e12)).toBe('$3.45T');
    expect(formatMarketCap(412.8e9)).toBe('$412.8B');
    expect(formatMarketCap(98.2e6)).toBe('$98.2M');
    expect(formatMarketCapChange(12.4e9)).toBe('+$12.4B');
    expect(formatMarketCapChange(-98.2e6)).toBe('−$98.2M');
  });

  it('reads a New York morning in both standard and daylight time', () => {
    expect(newYorkTime('2026-01-15', '08:30')).toBe(Date.parse('2026-01-15T13:30:00Z'));
    expect(newYorkTime('2026-07-15', '08:30')).toBe(Date.parse('2026-07-15T12:30:00Z'));
  });
});
