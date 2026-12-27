import { expect, it } from 'vitest';
import { displayName, displaySymbol, headerLabel, isBtcQuoted, isCryptoPair, kindOf, newsNames } from '../src/logic/assets';
import { searchCommodities } from '../src/data/yahoo';

it('maps Yahoo instrument types and display names', () => {
  expect(kindOf('EQUITY')).toBe('stock');
  expect(kindOf('INDEX')).toBe('index');
  expect(kindOf('CURRENCY')).toBe('currency');
  expect(displaySymbol('BTC-USD')).toBe('BTC');
  expect(displaySymbol('ETH-BTC')).toBe('ETH-BTC');
  expect(displaySymbol('GC=F')).toBe('GC');
  expect(displaySymbol('AAPL')).toBe('AAPL');
  expect(displayName('GC=F', 'Gold Feb 27')).toBe('Gold');
  expect(displayName('BTC-USD', 'Bitcoin USD')).toBe('Bitcoin');
  expect(displayName('ETH-BTC', 'Ethereum BTC')).toBe('Ethereum BTC');
  expect(isCryptoPair('ETH-BTC')).toBe(true);
  expect(isCryptoPair('BTC-USD')).toBe(true);
  expect(isCryptoPair('AAPL')).toBe(false);
  expect(isBtcQuoted('ETH-BTC')).toBe(true);
  expect(isBtcQuoted('SOL-USD', 'BTC')).toBe(true);
  expect(isBtcQuoted('ETH-USD', 'USD')).toBe(false);
  expect(headerLabel('^GSPC')).toBe('S&P 500');
  expect(headerLabel('AAPL', 'Apple Inc.')).toBe('Apple Inc.');
});

it('uses the names headlines use for a company, fund or commodity', () => {
  expect(newsNames('GOOGL', 'Alphabet Inc.')).toEqual(['Alphabet', 'Google']);
  expect(newsNames('GC=F', 'Gold')).toEqual(['Gold']);
  expect(newsNames('AAPL', 'Apple Inc.')).toEqual(['Apple']);
});

it('finds commodities by everyday names', () => {
  expect(searchCommodities('gold').map((hit) => hit.symbol)).toContain('GC=F');
  expect(searchCommodities('natgas')[0].symbol).toBe('NG=F');
});
