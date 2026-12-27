import type { AssetKind } from './types';

/** Futures Yahoo names by contract month ("Gold Feb 27"), with the names people use. */
export const COMMODITIES: Record<string, { name: string; keywords: string; news: string[] }> = {
  'GC=F': { name: 'Gold', keywords: 'gold xau metal comex', news: ['Gold'] },
  'SI=F': { name: 'Silver', keywords: 'silver xag metal comex', news: ['Silver'] },
  'CL=F': { name: 'Crude Oil (WTI)', keywords: 'crude oil wti petroleum energy', news: ['Oil', 'Crude', 'WTI'] },
  'BZ=F': { name: 'Brent Crude Oil', keywords: 'brent crude oil petroleum energy', news: ['Oil', 'Brent'] },
  'NG=F': { name: 'Natural Gas', keywords: 'natural gas natgas henry hub energy', news: ['Natural gas', 'Natgas'] },
  'HG=F': { name: 'Copper', keywords: 'copper metal comex', news: ['Copper'] },
  'PL=F': { name: 'Platinum', keywords: 'platinum metal', news: ['Platinum'] },
  'PA=F': { name: 'Palladium', keywords: 'palladium metal', news: ['Palladium'] },
  'RB=F': { name: 'Gasoline (RBOB)', keywords: 'gasoline rbob fuel energy', news: ['Gasoline'] },
  'HO=F': { name: 'Heating Oil', keywords: 'heating oil diesel energy', news: ['Heating oil', 'Diesel'] },
  'ZC=F': { name: 'Corn', keywords: 'corn grain agriculture', news: ['Corn'] },
  'ZW=F': { name: 'Wheat', keywords: 'wheat grain agriculture', news: ['Wheat'] },
  'ZS=F': { name: 'Soybeans', keywords: 'soybeans soy grain agriculture', news: ['Soybean', 'Soybeans'] },
  'KC=F': { name: 'Coffee', keywords: 'coffee arabica agriculture', news: ['Coffee'] },
  'SB=F': { name: 'Sugar', keywords: 'sugar agriculture', news: ['Sugar'] },
  'CC=F': { name: 'Cocoa', keywords: 'cocoa chocolate agriculture', news: ['Cocoa'] },
  'CT=F': { name: 'Cotton', keywords: 'cotton agriculture', news: ['Cotton'] },
};

const INSTRUMENT_KINDS: Record<string, AssetKind> = {
  EQUITY: 'stock',
  ETF: 'etf',
  CRYPTOCURRENCY: 'crypto',
  FUTURE: 'commodity',
  INDEX: 'index',
  CURRENCY: 'currency',
};

/** Default Yahoo Finance header strip, in the order that app shows them. */
export const MARKET_HEADER = [
  { symbol: '^GSPC', name: 'S&P 500' },
  { symbol: '^DJI', name: 'Dow 30' },
  { symbol: '^IXIC', name: 'Nasdaq' },
  { symbol: '^RUT', name: 'Russell 2000' },
  { symbol: 'CL=F', name: 'Crude Oil' },
  { symbol: 'GC=F', name: 'Gold' },
  { symbol: 'SI=F', name: 'Silver' },
  { symbol: '^TNX', name: '10-Yr Bond' },
  { symbol: '^VIX', name: 'VIX' },
  { symbol: 'BTC-USD', name: 'Bitcoin' },
  { symbol: 'EURUSD=X', name: 'EUR/USD' },
] as const;

export const MARKET_HEADER_SYMBOLS = MARKET_HEADER.map(({ symbol }) => symbol);

const HEADER_NAMES: Record<string, string> = Object.fromEntries(MARKET_HEADER.map(({ symbol, name }) => [symbol, name]));

export const headerLabel = (symbol: string, name?: string) => HEADER_NAMES[symbol] ?? name ?? displaySymbol(symbol);

export const kindOf = (instrumentType: string): AssetKind | undefined => INSTRUMENT_KINDS[instrumentType];

/** Yahoo crypto pairs StockWatch follows: dollar coins and BTC ratios such as `ETH-BTC`. */
export const isCryptoPair = (symbol: string) => symbol.endsWith('-USD') || symbol.endsWith('-BTC');

/** BTC-quoted ratios are not dollar prices. Yahoo marks them `currency: 'BTC'`. */
export const isBtcQuoted = (symbol: string, currency?: string) => currency === 'BTC' || symbol.endsWith('-BTC');

/** Extra crypto pairs Yahoo's dollar screener does not list. */
export const CRYPTO_PAIRS = [{ symbol: 'ETH-BTC', name: 'Ethereum BTC', kind: 'crypto' as const, exchange: 'Crypto' }];

export const KIND_LABELS: Record<AssetKind, string> = {
  stock: 'Stock',
  etf: 'ETF',
  crypto: 'Crypto',
  commodity: 'Commodity',
  index: 'Index',
  currency: 'Currency',
};

/** Ticker as people read it: `BTC`, not Yahoo's `BTC-USD` or `TAO22974-USD`. */
export function displaySymbol(symbol: string): string {
  if (symbol.endsWith('=F')) return symbol.slice(0, -2);
  if (symbol.endsWith('-USD')) return symbol.slice(0, -4).replace(/^([A-Z]+)\d{3,}$/, '$1');
  return symbol;
}

export const displayName = (symbol: string, yahooName: string) =>
  HEADER_NAMES[symbol] ?? COMMODITIES[symbol]?.name ?? yahooName.replace(/ USD$/, '');

/** Names headlines use where they differ from the legal name. */
const NEWS_NAMES: Record<string, string[]> = {
  GOOGL: ['Alphabet', 'Google'],
  GOOG: ['Alphabet', 'Google'],
  META: ['Meta'],
  JPM: ['JPMorgan'],
  XOM: ['Exxon', 'ExxonMobil'],
  SPY: ['S&P 500', 'Wall Street'],
  VOO: ['S&P 500', 'Wall Street'],
  IVV: ['S&P 500', 'Wall Street'],
  QQQ: ['Nasdaq'],
  DIA: ['Dow'],
  IWM: ['Russell 2000'],
  GLD: ['Gold'],
  SLV: ['Silver'],
  USO: ['Oil', 'Crude'],
  IBIT: ['Bitcoin'],
};

const LEGAL_SUFFIX =
  /[,\s]+(the|inc|incorporated|corp|corporation|co|company|companies|ltd|limited|plc|holdings?|group|n\.?v|s\.?a|platforms|& co|class [abc])\.?$/i;

function brandName(legalName: string): string {
  let name = legalName.replace(/\(.*?\)/g, '').replace(/^the /i, '').replace(/\.com\b/i, '').trim();
  while (LEGAL_SUFFIX.test(name)) name = name.replace(LEGAL_SUFFIX, '');
  return name;
}

export const newsNames = (symbol: string, name: string) =>
  COMMODITIES[symbol]?.news ?? NEWS_NAMES[symbol] ?? [brandName(name)];
