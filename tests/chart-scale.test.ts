import { describe, expect, it } from 'vitest';
import { buildScale, linePath, valueRange } from '../src/logic/chart-scale';

const points = [0, 10, 100, 110].map((t) => ({ t, v: t }));

describe('buildScale', () => {
  it('spaces points evenly across closed hours', () => {
    expect(buildScale(points, 300).xs).toEqual([0, 100, 200, 300]);
  });

  it('spaces points by the clock within a session', () => {
    expect(buildScale(points, 300, { start: 0, end: 300 }).xs).toEqual([0, 10, 100, 110]);
  });

  it('places a moment between its neighbours and nothing outside the data', () => {
    const { xAt } = buildScale(points, 300);
    expect(xAt(55)).toBe(150);
    expect(xAt(-1)).toBeNull();
    expect(xAt(111)).toBeNull();
    expect(xAt(0)).toBe(0);
    expect(xAt(110)).toBe(300);
  });

  it('scrubs to the nearest point that has a value', () => {
    const gappy = points.map((point, i) => (i === 1 ? { ...point, v: null } : point));
    expect(buildScale(points, 300).indexAt(120)).toBe(1);
    expect(buildScale(gappy, 300).indexAt(120)).toBe(2);
  });
});

it('breaks the line at gaps', () => {
  const path = linePath([
    { x: 0, y: 1 },
    { x: 1, y: null },
    { x: 2, y: 3 },
    { x: 3, y: 4 },
  ]);
  expect(path).toBe('M0.0 1.0M2.0 3.0L3.0 4.0');
});

it('gives a flat series a range to sit in', () => {
  expect(valueRange([5, null, 5])).toEqual({ min: 4, max: 6 });
});
