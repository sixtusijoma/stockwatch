import { describe, expect, it } from 'vitest';
import { buildGlobalM2, m2At, m2Overlay } from '../src/logic/m2';

const series = (entries: Record<string, number>) => new Map(Object.entries(entries));

const local = {
  US: series({ '2026-09-01': 23, '2026-10-01': 24, '2026-11-01': 25 }),
  'Euro area': series({ '2026-09-01': 10, '2026-10-01': 10 }),
  Japan: series({ '2026-09-01': 1500, '2026-10-01': 1500, '2026-11-01': 1500 }),
  China: series({ '2026-10-01': 350, '2026-11-01': 350 }),
};
const rate = (value: number) => series({ '2026-09-01': value, '2026-10-01': value, '2026-11-01': value });
const fx = { usdPerEuro: rate(1.2), yenPerUsd: rate(150), yuanPerUsd: rate(7) };

describe('buildGlobalM2', () => {
  const { points, coverage } = buildGlobalM2(local, fx);

  it('converts to dollars and sums only months every economy reports', () => {
    expect(points).toEqual([{ t: Date.UTC(2026, 9, 31), v: 24 + 12 + 10 + 50 }]);
  });

  it('states what each economy covers', () => {
    expect(coverage.find(({ economy }) => economy === 'Euro area')).toMatchObject({ from: '2026-09-01', to: '2026-10-01' });
  });
});

describe('m2Overlay', () => {
  const points = [10, 20, 30, 40].map((t) => ({ t, v: t }));
  const m2 = { status: 'success' as const, data: { points, coverage: [] } };

  it('follows the download', () => {
    expect(m2Overlay({ status: 'pending' }, 10, 40)).toEqual({ kind: 'loading' });
    expect(m2Overlay({ status: 'error' }, 10, 40)).toEqual({ kind: 'failed' });
  });

  it('needs four month-ends to draw a line', () => {
    expect(m2Overlay(m2, 15, 40)).toEqual({ kind: 'too-short' });
    expect(m2Overlay(m2, 5, 40)).toEqual({ kind: 'ready', points });
  });

  it('interpolates inside the data and never beyond it', () => {
    expect(m2At(points, 15)).toBe(15);
    expect(m2At(points, 41)).toBeNull();
    expect(m2At(points, 5)).toBeNull();
    expect(m2At(points, 10)).toBe(10);
  });

  it('skips a month whose exchange rate is missing', () => {
    const { points } = buildGlobalM2(local, { ...fx, usdPerEuro: series({}) });
    expect(points).toEqual([]);
  });
});
