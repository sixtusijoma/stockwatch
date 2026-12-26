import { describe, expect, it } from 'vitest';
import { findCatalyst, type CatalystQuery, type NewsItem } from '../src/logic/catalyst';

const MOVED_AT = Date.parse('2026-12-24T18:00:00Z');
const HOUR = 3_600_000;

const query: CatalystQuery = {
  kind: 'stock',
  names: ['Ondas'],
  ticker: 'ONDS',
  changePct: 10,
  movedAt: MOVED_AT,
  now: MOVED_AT + 44 * HOUR,
};

const news = (title: string, outlet: string, hours = -1): NewsItem => ({
  title,
  outlet,
  url: `https://example.com/${outlet}`,
  publishedAt: MOVED_AT + hours * HOUR,
});

describe('findCatalyst', () => {
  it('leads with the cause and backs it with a second outlet', () => {
    const found = findCatalyst(
      [
        news('Ondas climbs 8%; recovers from recent slide (ONDS)', 'Seeking Alpha'),
        news('ONDS Jumps on Army Contract Worth Up to $500 Million', '24/7 Wall St.'),
        news('ONDS Secures US Army Counter-Drone Contract Worth Up To $500M', 'Stocktwits', -2),
      ],
      query,
    );
    expect(found?.topic).toBe('deal');
    expect(found?.headline.outlet).toBe('24/7 Wall St.');
    expect(found?.corroboration?.outlet).toBe('Stocktwits');
  });

  it('is null when nothing states a cause', () => {
    const items = [
      news('Ondas climbs 8%; recovers from recent slide (ONDS)', 'Seeking Alpha'),
      news('Why Is Ondas Stock Gaining Thursday?', 'Benzinga'),
    ];
    expect(findCatalyst(items, query)).toBeNull();
  });

  it('does not mistake a day or a tally for a cause', () => {
    const titles = ['Ondas surges on Christmas Eve', 'Ondas leads gainers as 52 stocks advance', 'Why is Ondas soaring after the deal?'];
    expect(findCatalyst(titles.map((title, i) => news(title, `Outlet ${i}`)), query)).toBeNull();
  });

  it('ignores sites that generate a headline for every move', () => {
    expect(findCatalyst([news('Ondas soars on Army contract', 'kalkine.com')], query)).toBeNull();
  });

  it('is null when the headline is about another company', () => {
    expect(findCatalyst([news('Red Cat soars on Army contract', 'Benzinga')], query)).toBeNull();
  });

  it('rejects headlines that describe the opposite move', () => {
    const drop = news('Ondas plunges after losing Army contract', 'Benzinga');
    expect(findCatalyst([drop], query)).toBeNull();
    expect(findCatalyst([drop], { ...query, changePct: -10 })?.headline).toEqual(drop);
  });

  it('ignores news more than 24 hours from the move, and news from the future', () => {
    const title = 'Ondas soars on Army contract';
    expect(findCatalyst([news(title, 'Benzinga', -25)], query)).toBeNull();
    expect(findCatalyst([news(title, 'Benzinga', 25)], query)).toBeNull();
    expect(findCatalyst([news(title, 'Benzinga', 2)], { ...query, now: MOVED_AT + HOUR })).toBeNull();
    expect(findCatalyst([news(title, 'Benzinga', -23)], query)).not.toBeNull();
  });

  it('does not count a reprint as a second outlet, and credits the original', () => {
    const title = 'Ondas soars 10% on $500 million Army contract';
    const found = findCatalyst([news(title, 'Yahoo Finance'), news(title, '24/7 Wall St.')], query);
    expect(found?.headline.outlet).toBe('24/7 Wall St.');
    expect(found?.corroboration).toBeNull();
  });

  it('needs a second outlet when a headline has a cause but no direction', () => {
    const first = news('Ondas awarded $500 million Army contract', 'Reuters');
    const second = news('Ondas wins Army contract valued at $500 million', 'Benzinga', -3);
    expect(findCatalyst([first], query)).toBeNull();
    expect(findCatalyst([first, second], query)?.corroboration).not.toBeNull();
  });

  it('prefers the more recent of two equal headlines', () => {
    const older = news('Ondas soars on Navy contract', 'A', -20);
    const newer = news('Ondas soars on Army contract', 'B', -1);
    expect(findCatalyst([older, newer], query)?.headline).toEqual(newer);
  });

  it('skips forecasts and quote pages', () => {
    const items = [
      news('Ondas (ONDS) stock price, news and contract updates rise', 'Portal'),
      news('Should you buy Ondas as it soars on contract wins?', 'Blog'),
    ];
    expect(findCatalyst(items, query)).toBeNull();
  });

  it('pairs an earnings 8-K with coverage of the results', () => {
    const filing = { ...news('Ondas 8-K: Results of operations', 'SEC EDGAR'), filingItems: ['2.02', '9.01'] };
    const story = news('Ondas soars after record quarterly revenue', 'Reuters');
    const found = findCatalyst([filing, story], query);
    expect(found?.headline).toEqual(story);
    expect(found?.corroboration).toEqual(filing);
    expect(findCatalyst([filing], query)).toBeNull();
  });

  it('matches a ticker only as a whole, uppercase word', () => {
    const target = { ...query, names: ['Bittensor'], ticker: 'ON' };
    expect(findCatalyst([news('Chipmakers soar on contract wins', 'A')], target)).toBeNull();
    expect(findCatalyst([news('ON soars after contract win', 'A')], target)).not.toBeNull();
  });
});
