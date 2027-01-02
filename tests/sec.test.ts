import { afterEach, expect, it, vi } from 'vitest';
import { earningsDate, earningsFilingKind, fetchEarningsReleases } from '../src/data/sec';

afterEach(() => vi.unstubAllGlobals());

it('dates weekend results by the event, not the Monday filing', () => {
  const berkshire = { items: ['2.02', '9.01'], eventDate: '2026-11-07', fileDate: '2026-11-09' };
  expect(earningsDate(berkshire)).toBe('2026-11-07');
});

it('dates results by the filing when it bundles an earlier event', () => {
  const meta = { items: ['1.01', '2.02', '8.01', '9.01'], eventDate: '2026-10-19', fileDate: '2026-10-21' };
  expect(earningsDate(meta)).toBe('2026-10-21');
});

it('tells quarterly results apart from production, guidance and preliminary Item 2.02 filings', () => {
  expect(
    earningsFilingKind(
      'Item 2.02 Results of Operations and Financial Condition. On October 21, 2026, Tesla, Inc. released its financial results for the quarter ended September 30, 2026 by posting its Third Quarter 2026 Update.',
    ),
  ).toBe('earnings');
  expect(
    earningsFilingKind(
      'Item 2.02 Results of Operations and Financial Condition. On October 2, 2026, Tesla, Inc. published the press release which is attached hereto as Exhibit 99.1.',
    ),
  ).toBeNull();
  expect(
    earningsFilingKind(
      'Exhibit 99.1 Tesla Third Quarter 2026 Production, Deliveries & Deployments. Tesla will post its financial results for the third quarter of 2026 after market close on Wednesday, October 21, 2026. Our net income and cash flow results will be announced along with the rest of our financial performance when we announce Q3 earnings.',
    ),
  ).toBe('other');
  expect(
    earningsFilingKind(
      'Item 2.02. On January 5, 2026, Lucid Group, Inc. issued a press release announcing its production and delivery totals for the fourth quarter and full year ended December 31, 2025.',
    ),
  ).toBe('other');
  expect(
    earningsFilingKind(
      'Item 2.02. On May 5, 2026, Lucid Group, Inc. issued a press release announcing its results for the first quarter ended March 31, 2026.',
    ),
  ).toBe('earnings');
  expect(
    earningsFilingKind(
      'Item 2.02. On November 2, 2026, Apple Inc. issued a press release regarding Apple’s financial results for its fourth fiscal quarter ended September 26, 2026.',
    ),
  ).toBe('earnings');
  expect(
    earningsFilingKind(
      'Item 2.02. On January 2, 2019, Apple Inc. issued a public letter to investors revising its guidance for its first fiscal quarter ending December 29, 2018.',
    ),
  ).toBe('other');
  expect(
    earningsFilingKind(
      'Item 2.02 Results of Operations and Financial Condition. On January 28, 2019, NVIDIA Corporation issued a press release and shareholder letter updating its guidance for the quarter ended January 27, 2019.',
    ),
  ).toBe('other');
  expect(
    earningsFilingKind(
      'Item 2.02 Results of Operations and Financial Condition. On August 8, 2022, NVIDIA Corporation issued a press release announcing selected preliminary financial results for the second quarter ended July 31, 2022.',
    ),
  ).toBe('other');
  expect(
    earningsFilingKind(
      'Item 2.02 Results of Operations and Financial Condition. On August 24, 2022, NVIDIA Corporation issued a press release announcing its results for the quarter ended July 31, 2022.',
    ),
  ).toBe('earnings');
  expect(
    earningsFilingKind(
      'Item 2.02. Set forth below are certain preliminary and unaudited estimates of selected financial information of Rivian Automotive, Inc. for the three months ended June 30, 2026.',
    ),
  ).toBe('other');
  expect(
    earningsFilingKind('Q3 2026 Update. GAAP net income. EPS attributable to common stockholders, diluted (GAAP) 0.39.'),
  ).toBe('earnings');
});

const searchHit = (
  adsh: string,
  file: string,
  date: string,
  items: string[],
  cik = '0001318605',
  form = '8-K',
) => ({
  _id: `${adsh}:${file}`,
  _source: { adsh, period_ending: date, file_date: date, items, ciks: [cik], form },
});

const searchPage = (hits: ReturnType<typeof searchHit>[]) => ({
  hits: { total: { value: hits.length }, hits },
});

it('keeps one Tesla earnings marker per quarter and leaves isolated reports from other companies', async () => {
  const tesla = [
    searchHit('0001628280-26-000016', 'tsla-20260102.htm', '2026-01-02', ['2.02', '9.01']),
    searchHit('0001628280-26-003837', 'tsla-20260128.htm', '2026-01-28', ['2.02', '9.01']),
    searchHit('0001628280-26-022956', 'tsla-20260402.htm', '2026-04-02', ['2.02', '9.01']),
    searchHit('0001628280-26-026551', 'tsla-20260422.htm', '2026-04-22', ['2.02', '9.01']),
    searchHit('0001628280-26-046717', 'tsla-20260702.htm', '2026-07-02', ['2.02', '9.01']),
    searchHit('0001628280-26-049213', 'tsla-20260722.htm', '2026-07-22', ['2.02', '9.01']),
    searchHit('0001628280-26-064366', 'tsla-20261002.htm', '2026-10-02', ['2.02', '9.01']),
    searchHit('0001628280-26-066738', 'tsla-20261021.htm', '2026-10-21', ['2.02', '9.01']),
    searchHit('0001193125-21-250350', 'd198417d8ka.htm', '2021-08-12', ['2.02', '9.01'], '0001318605', '8-K/A'),
  ];
  const production = (day: string, quarter: string) =>
    `<html><body>Item 2.02 Results of Operations and Financial Condition. On ${day}, Tesla, Inc. published the press release which is attached hereto as Exhibit 99.1.</body></html>`;
  const earnings = (day: string, quarter: string) =>
    `<html><body>Item 2.02 Results of Operations and Financial Condition. On ${day}, Tesla, Inc. released its financial results for the quarter ended ${quarter}.</body></html>`;
  const exhibit = (quarter: string) =>
    `<html><body>Exhibit 99.1 Tesla ${quarter} Production, Deliveries & Deployments. Tesla will post its financial results for the quarter after market close.</body></html>`;

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('search-index') && href.includes('ciks=0001318605')) return Response.json(searchPage(tesla));
      if (href.includes('search-index') && href.includes('ciks=0000320193')) {
        return Response.json(
          searchPage([
            searchHit('0000320193-26-000005', 'aapl-20260129.htm', '2026-01-29', ['2.02', '9.01'], '0000320193'),
            searchHit('0000320193-26-000011', 'aapl-20260430.htm', '2026-04-30', ['2.02', '9.01'], '0000320193'),
            searchHit('0000320193-26-000018', 'aapl-20260730.htm', '2026-07-30', ['2.02', '9.01'], '0000320193'),
            searchHit('0000320193-26-000024', 'aapl-20261102.htm', '2026-11-02', ['2.02', '9.01'], '0000320193'),
          ]),
        );
      }
      if (href.endsWith('tsla-20260102.htm')) return new Response(production('January 2, 2026', 'Fourth Quarter 2025'));
      if (href.endsWith('tsla-20260402.htm')) return new Response(production('April 2, 2026', 'First Quarter 2026'));
      if (href.endsWith('tsla-20260702.htm')) return new Response(production('July 2, 2026', 'Second Quarter 2026'));
      if (href.endsWith('tsla-20261002.htm')) return new Response(production('October 2, 2026', 'Third Quarter 2026'));
      if (href.endsWith('tsla-20260128.htm')) return new Response(earnings('January 28, 2026', 'December 31, 2025'));
      if (href.endsWith('tsla-20260422.htm')) return new Response(earnings('April 22, 2026', 'March 31, 2026'));
      if (href.endsWith('tsla-20260722.htm')) return new Response(earnings('July 22, 2026', 'June 30, 2026'));
      if (href.endsWith('tsla-20261021.htm')) return new Response(earnings('October 21, 2026', 'September 30, 2026'));
      if (href.endsWith('index.json') && href.includes('000162828026000016')) {
        return Response.json({ directory: { item: [{ name: 'exhibit991.htm' }] } });
      }
      if (href.endsWith('index.json') && href.includes('000162828026022956')) {
        return Response.json({ directory: { item: [{ name: 'exhibit991.htm' }] } });
      }
      if (href.endsWith('index.json') && href.includes('000162828026046717')) {
        return Response.json({ directory: { item: [{ name: 'exhibit991.htm' }] } });
      }
      if (href.endsWith('index.json') && href.includes('000162828026064366')) {
        return Response.json({ directory: { item: [{ name: 'exhibit991111111.htm' }] } });
      }
      if (href.includes('exhibit991')) return new Response(exhibit('Quarter'));
      return new Response(`missing ${href}`, { status: 404 });
    }),
  );

  await expect(fetchEarningsReleases(1318605, '2026-12-31')).resolves.toEqual([
    { date: '2026-01-28', url: 'https://www.sec.gov/Archives/edgar/data/1318605/000162828026003837/0001628280-26-003837-index.htm' },
    { date: '2026-04-22', url: 'https://www.sec.gov/Archives/edgar/data/1318605/000162828026026551/0001628280-26-026551-index.htm' },
    { date: '2026-07-22', url: 'https://www.sec.gov/Archives/edgar/data/1318605/000162828026049213/0001628280-26-049213-index.htm' },
    { date: '2026-10-21', url: 'https://www.sec.gov/Archives/edgar/data/1318605/000162828026066738/0001628280-26-066738-index.htm' },
  ]);

  await expect(fetchEarningsReleases(320193, '2026-12-31')).resolves.toEqual([
    { date: '2026-01-29', url: 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000005/0000320193-26-000005-index.htm' },
    { date: '2026-04-30', url: 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000011/0000320193-26-000011-index.htm' },
    { date: '2026-07-30', url: 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000018/0000320193-26-000018-index.htm' },
    { date: '2026-11-02', url: 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000024/0000320193-26-000024-index.htm' },
  ]);
});

it('keeps nearby Item 2.02 filings when a document read fails on the network', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('search-index')) {
        return Response.json(
          searchPage([
            searchHit('0001318605-26-000016', 'tsla-20260102.htm', '2026-01-02', ['2.02', '9.01']),
            searchHit('0001318605-26-003837', 'tsla-20260128.htm', '2026-01-28', ['2.02', '9.01']),
          ]),
        );
      }
      throw new TypeError('Network request failed');
    }),
  );
  await expect(fetchEarningsReleases(1318605, '2026-12-31')).resolves.toEqual([
    { date: '2026-01-02', url: 'https://www.sec.gov/Archives/edgar/data/1318605/000131860526000016/0001318605-26-000016-index.htm' },
    { date: '2026-01-28', url: 'https://www.sec.gov/Archives/edgar/data/1318605/000131860526003837/0001318605-26-003837-index.htm' },
  ]);
});

it('keeps a nearby Item 2.02 when the filing document cannot be read', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes('search-index')) {
        return Response.json(
          searchPage([
            searchHit('0000320193-19-000002', 'a8-kjanuary2019122019.htm', '2019-01-02', ['2.02', '9.01'], '0000320193'),
            searchHit('0000320193-19-000007', 'a8-kq1201912292018.htm', '2019-01-29', ['2.02', '9.01'], '0000320193'),
          ]),
        );
      }
      return new Response('missing', { status: 404 });
    }),
  );
  await expect(fetchEarningsReleases(320193, '2026-12-31')).resolves.toEqual([
    { date: '2019-01-02', url: 'https://www.sec.gov/Archives/edgar/data/320193/000032019319000002/0000320193-19-000002-index.htm' },
    { date: '2019-01-29', url: 'https://www.sec.gov/Archives/edgar/data/320193/000032019319000007/0000320193-19-000007-index.htm' },
  ]);
});
