import { isBtcQuoted } from './assets';
import type { AssetKind } from './types';

type QuoteUnit = { symbol: string; currency?: string };

const btcRatio = (unit?: QuoteUnit) => !!unit && isBtcQuoted(unit.symbol, unit.currency);

const priceFormat = (digits: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

function priceDigits(value: number): number {
  const size = Math.abs(value);
  if (size >= 1 || size === 0) return 2;
  return Math.min(10, 3 - Math.floor(Math.log10(size)));
}

export const formatPrice = (value: number) => priceFormat(priceDigits(value)).format(value);

/** Indexes, yields, FX and BTC ratios are not dollar prices, so they keep Yahoo’s own precision. */
export function formatQuote(kind: AssetKind, value: number, unit?: QuoteUnit): string {
  if (btcRatio(unit)) return value.toFixed(6);
  if (kind === 'currency') return value.toFixed(4);
  if (kind === 'index') {
    const digits = Math.abs(value) < 20 ? 3 : 2;
    return new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  }
  return formatPrice(value);
}

const REVENUE_UNITS = [
  { size: 1e12, suffix: 'T' },
  { size: 1e9, suffix: 'B' },
  { size: 1e6, suffix: 'M' },
  { size: 1e3, suffix: 'K' },
] as const;

/** Compact dollars with three or four significant digits, so `$109.4B` fits where `$109,417,000,000` would not. */
export function formatRevenue(value: number): string {
  const sign = value < 0 ? '−' : '';
  const abs = Math.abs(value);
  const unit = REVENUE_UNITS.find(({ size }) => abs >= size);
  if (!unit) return `${sign}$${abs.toFixed(0)}`;
  const scaled = abs / unit.size;
  const places = scaled >= 1000 ? 0 : scaled >= 100 ? 1 : scaled >= 10 ? 1 : 2;
  return `${sign}$${scaled.toFixed(places)}${unit.suffix}`;
}

export function formatRevenueLine(actual: number, estimate?: number): string {
  return estimate === undefined ? formatRevenue(actual) : `${formatRevenue(actual)} vs ${formatRevenue(estimate)} est.`;
}

/** Compact market cap, using the same figures as revenue: `$3.45T`, `$412.8B`, `$98.2M`. */
export const formatMarketCap = formatRevenue;

/** Signed compact change in market cap, such as `+$12.4B`. */
export function formatMarketCapChange(change: number): string {
  return `${change < 0 ? '−' : '+'}${formatRevenue(Math.abs(change))}`;
}

/** Signed change, using the precision of the price it belongs to. */
export function formatChange(change: number, price: number, unit?: QuoteUnit): string {
  const sign = change < 0 ? '−' : '+';
  if (btcRatio(unit)) return sign + Math.abs(change).toFixed(6);
  return sign + priceFormat(priceDigits(price)).format(Math.abs(change));
}

export function formatPercent(value: number): string {
  return `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(2)}%`;
}

export const formatRatio = (value: number) => `${value.toFixed(value >= 100 ? 0 : 1)}x`;

export function formatCompact(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(value);
}

export const formatRate = (value: number) => `${value.toFixed(2)}%`;

export function formatRateRange(lower: number, upper: number): string {
  return lower === upper ? formatRate(upper) : `${lower.toFixed(2)}–${upper.toFixed(2)}%`;
}

export const formatTrillions = (value: number) => `$${value.toFixed(1)}T`;

/** 12-hour clock with AM/PM. Some engines put a narrow no-break space before AM/PM. */
export function formatTime(ms: number, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone })
    .format(ms)
    .replace(/\u202f/g, ' ');
}

export function formatDate(ms: number, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone }).format(ms);
}

export const formatDateTime = (ms: number, timeZone?: string) =>
  `${formatDate(ms, timeZone)}, ${formatTime(ms, timeZone)}`;

/** Formats a calendar date such as `2026-12-10` without shifting it across time zones. */
export const formatDay = (day: string) => formatDate(Date.parse(day), 'UTC');

/** Month and day only, such as `Jul 22`, for a compact earnings caption. */
export const formatShortDay = (day: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(Date.parse(day));

export function formatMonth(day: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(day));
}

export function formatQuarter(day: string): string {
  const date = new Date(day);
  return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${date.getUTCFullYear()}`;
}

export type FiscalQuarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';

/** Fiscal quarter when filings name it, otherwise the calendar quarter of the period end. */
export function fiscalQuarter(period: string | undefined, end: string | undefined): FiscalQuarter | undefined {
  if (period === 'Q1' || period === 'Q2' || period === 'Q3' || period === 'Q4') return period;
  if (!end) return undefined;
  return `Q${Math.floor(new Date(end).getUTCMonth() / 3) + 1}` as FiscalQuarter;
}

/** Calendar date in New York, where US markets, the Fed and the statistics agencies publish. */
export function newYorkDay(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(ms);
}

/** The moment of a New York wall-clock time such as `08:30`, in standard or daylight time. */
export function newYorkTime(day: string, time: string): number {
  const standard = Date.parse(`${day}T${time}:00-05:00`);
  const hour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' });
  return hour.format(standard) === time.slice(0, 2) ? standard : standard - 3_600_000;
}
