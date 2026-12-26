import { expect, it } from 'vitest';
import { earningsDate } from '../src/data/sec';

it('dates weekend results by the event, not the Monday filing', () => {
  const berkshire = { items: ['2.02', '9.01'], eventDate: '2026-11-07', fileDate: '2026-11-09' };
  expect(earningsDate(berkshire)).toBe('2026-11-07');
});

it('dates results by the filing when it bundles an earlier event', () => {
  const meta = { items: ['1.01', '2.02', '8.01', '9.01'], eventDate: '2026-10-19', fileDate: '2026-10-21' };
  expect(earningsDate(meta)).toBe('2026-10-21');
});
