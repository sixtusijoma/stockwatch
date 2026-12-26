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
};

export const kindOf = (instrumentType: string): AssetKind | undefined => INSTRUMENT_KINDS[instrumentType];

export const KIND_LABELS: Record<AssetKind, string> = {
  stock: 'Stock',
  etf: 'ETF',
  crypto: 'Crypto',
  commodity: 'Commodity',
};

/** Ticker as people read it: `BTC`, not Yahoo's `BTC-USD` or `TAO22974-USD`. */
export function displaySymbol(symbol: string): string {
  if (symbol.endsWith('=F')) return symbol.slice(0, -2);
  if (symbol.endsWith('-USD')) return symbol.slice(0, -4).replace(/^([A-Z]+)\d{3,}$/, '$1');
  return symbol;
}

export const displayName = (symbol: string, yahooName: string) =>
  COMMODITIES[symbol]?.name ?? yahooName.replace(/ USD$/, '');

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
