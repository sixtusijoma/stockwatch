/**
 * Rebuilds src/data/macro-history.json from ALFRED, FRED and the Federal Reserve.
 * Run with `npm run macro:update`.
 */
import { writeFileSync } from 'node:fs';
import { fetchRateDecisions, fetchReleases, fetchTargetRange } from '../src/data/macro';
import { getText } from '../src/data/http';
import { parseFredCsv, readRateDecision, RELEASE_KINDS, type RateDecision } from '../src/logic/macro';
import { USER_AGENT } from './dev-proxy';

const nodeFetch = globalThis.fetch;
globalThis.fetch = (url) => nodeFetch(url, { headers: { 'User-Agent': USER_AGENT } });

/** First dates with real-time data for each series; FOMC statements began in 1994. */
const FIRST = { cpi: '1994-01-01', pce: '2000-08-01', jobs: '1994-01-01', gdp: '1994-01-01', ppi: '2014-02-19' };

/** Years no longer on the Fed's current calendar page have one archive page each. */
async function fetchArchivedDecisions(): Promise<RateDecision[]> {
  const single = parseFredCsv(await getText('https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFEDTAR'))[0];
  const range = await fetchTargetRange('2008-12-16');
  const decisions: RateDecision[] = [];
  for (let year = 1994; year <= 2020; year++) {
    const html = await getText(`https://www.federalreserve.gov/monetarypolicy/fomchistorical${year}.htm`);
    for (const panel of html.split(/<h5[^>]*>/).slice(1)) {
      const heading = panel.slice(0, panel.indexOf('<'));
      const link = panel.match(/href="[^"]*?((?:19|20)\d{6})[^"]*"[^>]*>\s*(?:FOMC )?Statement\s*</);
      if (!link) continue;
      const date = link[1].replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
      const target = date >= '2008-12-16' ? range : { upper: single, lower: single };
      const decision =
        date === '2008-12-16'
          ? { date, range: { lower: 0, upper: 0.25, change: 0.25 - single.get('2008-12-15')! } }
          : readRateDecision(date, target.upper, target.lower);
      if (/meeting/i.test(heading) || decision.range?.change) decisions.push(decision);
    }
  }
  return decisions.sort((a, b) => a.date.localeCompare(b.date));
}

async function main() {
  const history: Record<string, unknown[]> = {};
  const decisions = [...(await fetchArchivedDecisions()), ...(await fetchRateDecisions('2020-12-31'))];
  history.fomc = decisions.flatMap(({ date, range }) => (range ? [[date, range.lower, range.upper, range.change]] : []));
  console.log('fomc', history.fomc.length);

  await Promise.all(
    RELEASE_KINDS.map(async (kind) => {
      const releases = await fetchReleases(kind, FIRST[kind]);
      history[kind] = releases.map(({ date, period, headline, detail }) => [date, period, headline, detail]);
      console.log(kind, releases.length);
    }),
  );

  const body = Object.entries(history).map(
    ([kind, rows]) => `  "${kind}": [\n${rows.map((row) => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]`,
  );
  writeFileSync(new URL('../src/data/macro-history.json', import.meta.url), `{\n${body.join(',\n')}\n}\n`);
}

void main();
