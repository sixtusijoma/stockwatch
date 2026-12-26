import { describe, expect, it } from 'vitest';
import { matchCrypto, mergeHits, searchView, type SearchHit } from '../src/logic/search';

const hit = (symbol: string, name = symbol, kind: SearchHit['kind'] = 'stock'): SearchHit => ({ symbol, name, kind, exchange: '' });
const symbols = (hits: SearchHit[]) => hits.map(({ symbol }) => symbol);

it('puts an exact ticker first and drops repeats', () => {
  expect(symbols(mergeHits('gld', [hit('GC=F')], [hit('GOLD'), hit('GLD'), hit('GC=F')]))).toEqual(['GLD', 'GC=F', 'GOLD']);
});

it('matches coins by ticker or the start of the name', () => {
  const coins = [hit('TAO22974-USD', 'Bittensor', 'crypto'), hit('BTC-USD', 'Bitcoin', 'crypto')];
  expect(symbols(matchCrypto('tao', coins))).toEqual(['TAO22974-USD']);
  expect(symbols(matchCrypto('Bit', coins))).toEqual(['TAO22974-USD', 'BTC-USD']);
});

describe('searchView', () => {
  const gold = [hit('GC=F')];
  const found = { status: 'success' as const, data: [hit('GLD')] };

  it('suggests until something is typed', () => {
    expect(searchView('  ', [], { status: 'pending' })).toEqual({ kind: 'suggestions' });
  });

  it('shows instant matches while the lookup runs, or if it fails', () => {
    expect(searchView('gold', gold, { status: 'pending' }).kind).toBe('results');
    expect(searchView('gold', gold, { status: 'error' }).kind).toBe('results');
  });

  it('tells searching, failing and finding nothing apart', () => {
    expect(searchView('x', [], { status: 'pending' })).toEqual({ kind: 'searching' });
    expect(searchView('x', [], { status: 'error' })).toEqual({ kind: 'failed' });
    expect(searchView('x', [], { status: 'success', data: [] })).toEqual({ kind: 'empty' });
    expect(searchView('x', [], found)).toEqual({ kind: 'results', hits: found.data });
  });
});
