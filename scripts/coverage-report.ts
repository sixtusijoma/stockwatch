import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import libCoverage, { type CoverageMapData } from 'istanbul-lib-coverage';
import { createContext } from 'istanbul-lib-report';
import reports from 'istanbul-reports';

type Loc = { start: { line: number; column?: number | null } };
type FileCoverage = {
  path?: string;
  statementMap: Record<string, Loc>;
  fnMap: Record<string, { name: string; decl: Loc }>;
  branchMap: Record<string, { type: string; loc: Loc }>;
  s: Record<string, number>;
  f: Record<string, number>;
  b: Record<string, number[]>;
};

const isAppSource = (path: string) => path.includes('/src/') && !path.includes('node_modules');

function indexBy<T>(map: Record<string, T>, key: (meta: T) => string) {
  const index = new Map<string, string>();
  for (const [id, meta] of Object.entries(map)) index.set(key(meta), id);
  return index;
}

const at = (loc: Loc) => `${loc.start.line}:${loc.start.column ?? 0}`;

/** Vitest and Babel record the same branches with different end columns. Copy hits onto one map. */
function align(base: FileCoverage, extra: FileCoverage): FileCoverage {
  const aligned = structuredClone(base);
  for (const id of Object.keys(aligned.s)) aligned.s[id] = 0;
  for (const id of Object.keys(aligned.f)) aligned.f[id] = 0;
  for (const id of Object.keys(aligned.b)) aligned.b[id] = aligned.b[id].map(() => 0);

  const statements = indexBy(base.statementMap, at);
  for (const [id, meta] of Object.entries(extra.statementMap)) {
    const match = statements.get(at(meta));
    if (match !== undefined) aligned.s[match] = extra.s[id];
  }

  const functions = indexBy(base.fnMap, (meta) => `${meta.name}@${at(meta.decl)}`);
  for (const [id, meta] of Object.entries(extra.fnMap)) {
    const match = functions.get(`${meta.name}@${at(meta.decl)}`);
    if (match !== undefined) aligned.f[match] = extra.f[id];
  }

  const branches = indexBy(base.branchMap, (meta) => `${meta.type}@${at(meta.loc)}`);
  for (const [id, meta] of Object.entries(extra.branchMap)) {
    const match = branches.get(`${meta.type}@${at(meta.loc)}`);
    if (match === undefined) continue;
    extra.b[id].forEach((hits, i) => {
      if (aligned.b[match][i] !== undefined) aligned.b[match][i] = hits;
    });
  }
  return aligned;
}

function readCoverage(path: string): Record<string, FileCoverage> {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, FileCoverage>;
  return Object.fromEntries(Object.entries(raw).filter(([file]) => isAppSource(file)));
}

const unitPath = 'coverage/unit/coverage-final.json';
if (!existsSync(unitPath)) throw new Error('Run the unit tests with coverage first');

const unit = readCoverage(unitPath);
const map = libCoverage.createCoverageMap(unit as unknown as CoverageMapData);

if (existsSync('coverage/e2e')) {
  for (const file of readdirSync('coverage/e2e')) {
    if (!file.endsWith('.json')) continue;
    const extra = readCoverage(join('coverage/e2e', file));
    const aligned: Record<string, FileCoverage> = {};
    for (const [path, data] of Object.entries(extra)) aligned[path] = unit[path] ? align(unit[path], data) : data;
    map.merge(aligned as unknown as CoverageMapData);
  }
}

mkdirSync('coverage/merged', { recursive: true });
const context = createContext({ dir: 'coverage/merged', coverageMap: map });
reports.create('text').execute(context);
reports.create('json-summary').execute(context);

const summary = JSON.parse(readFileSync('coverage/merged/coverage-summary.json', 'utf8')).total;
const lines = summary.lines.pct;
const branches = summary.branches.pct;
writeFileSync('coverage/merged/summary.txt', `line ${lines}%\nbranch ${branches}%\n`);
console.log(`line ${lines}%`);
console.log(`branch ${branches}%`);
