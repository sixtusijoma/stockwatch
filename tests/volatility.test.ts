import { describe, expect, it } from 'vitest';
import { assessMove } from '../src/logic/volatility';

/** 22 closes that alternate by `pct`, so the average daily move is about `pct`. */
const closes = (pct: number) => Array.from({ length: 22 }, (_, i) => (i % 2 ? 100 * (1 + pct / 100) : 100));

describe('assessMove', () => {
  it.each(['stock', 'etf', 'commodity'] as const)('flags a %s at 3%% in either direction', (kind) => {
    expect(assessMove(kind, 3, closes(5)).kind).toBe('volatile');
    expect(assessMove(kind, -3, closes(5)).kind).toBe('volatile');
    expect(assessMove(kind, 2.99, closes(5)).kind).toBe('calm');
  });

  it('flags crypto only at 5%', () => {
    expect(assessMove('crypto', 4.99, closes(5)).kind).toBe('calm');
    expect(assessMove('crypto', -5, closes(5)).kind).toBe('volatile');
  });

  it('flags a small move that is more than twice the usual one', () => {
    expect(assessMove('etf', 1.3, closes(0.5))).toMatchObject({ kind: 'volatile', reason: 'unusual' });
    expect(assessMove('etf', 0.9, closes(0.5)).kind).toBe('calm');
  });

  it('leaves the judged session out of its own average', () => {
    const quietThenJump = [...closes(0.5).slice(0, -1), 150];
    expect(assessMove('stock', 2, quietThenJump)).toMatchObject({ reason: 'unusual' });
  });

  it('does not call a move unusual without 20 sessions to compare', () => {
    expect(assessMove('stock', 2, [100, 100.1, 102]).kind).toBe('calm');
  });
});
