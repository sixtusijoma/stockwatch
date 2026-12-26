import { buildGlobalM2, type GlobalM2 } from '../logic/m2';
import { parseFredCsv, type Observations } from '../logic/macro';
import { getJson, getText } from './http';

const scale = (series: Observations, factor: number): Observations =>
  new Map([...series].map(([month, value]) => [month, value * factor]));

const firstOfMonth = (month: string) => `${month.slice(0, 4)}-${month.slice(-2)}-01`;

/** Splits plain CSV rows and reads a month and a value from the given columns. */
function readColumns(csv: string, monthColumn: number, valueColumn: number): Observations {
  const rows = csv.trim().split('\n').map((line) => line.trim().split(','));
  return new Map(
    rows
      .filter((row) => /^\d{4}-?\d{2}$/.test(row[monthColumn] ?? '') && row[valueColumn])
      .map((row) => [firstOfMonth(row[monthColumn]), Number(row[valueColumn])]),
  );
}

/** Federal Reserve via FRED, billions of dollars. */
async function fetchUs() {
  const [m2] = parseFredCsv(await getText('https://fred.stlouisfed.org/graph/fredgraph.csv?id=M2SL'));
  return scale(m2, 1e-3);
}

/** European Central Bank, millions of euros. */
async function fetchEuroArea() {
  const csv = await getText(
    'https://data-api.ecb.europa.eu/service/data/BSI/M.U2.Y.V.M20.X.1.U2.2300.Z01.E?format=csvdata&detail=dataonly',
  );
  const header = csv.slice(0, csv.indexOf('\n')).trim().split(',');
  return scale(readColumns(csv, header.indexOf('TIME_PERIOD'), header.indexOf('OBS_VALUE')), 1e-6);
}

/** Bank of Japan, hundreds of millions of yen. */
async function fetchJapan() {
  const csv = await getText(
    'https://www.stat-search.boj.or.jp/api/v1/getDataCode?format=csv&lang=en&db=MD02&code=MAM1NAM2M2MO',
  );
  return scale(readColumns(csv, 6, 7), 1e-4);
}

/**
 * People's Bank of China figures, hundreds of millions of yuan. FRED stopped carrying China's M2 in
 * August 2019, so this reads Eastmoney's public copy, which matches FRED for the years both cover.
 */
async function fetchChina() {
  const url =
    'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_CURRENCY_SUPPLY&columns=REPORT_DATE,BASIC_CURRENCY&pageSize=1000&sortColumns=REPORT_DATE&sortTypes=1';
  const { result } = await getJson<{ result: { data: { REPORT_DATE: string; BASIC_CURRENCY: number }[] } }>(url);
  return new Map(result.data.map((row) => [row.REPORT_DATE.slice(0, 10), row.BASIC_CURRENCY * 1e-4]));
}

export async function fetchGlobalM2(): Promise<GlobalM2> {
  const [us, euroArea, japan, china, fx] = await Promise.all([
    fetchUs(),
    fetchEuroArea(),
    fetchJapan(),
    fetchChina(),
    getText('https://fred.stlouisfed.org/graph/fredgraph.csv?id=EXUSEU,EXJPUS,EXCHUS').then(parseFredCsv),
  ]);
  const [usdPerEuro, yenPerUsd, yuanPerUsd] = fx;
  return buildGlobalM2(
    { US: us, 'Euro area': euroArea, Japan: japan, China: china },
    { usdPerEuro, yenPerUsd, yuanPerUsd },
  );
}
