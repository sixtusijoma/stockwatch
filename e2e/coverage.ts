import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

const FILE = 'coverage/e2e/browser.json';

type Hits = { s: Record<string, number>; f: Record<string, number>; b: Record<string, number[]> };

/** Adds this page's coverage to the run. A reload starts a fresh page, so earlier hits are kept here. */
export async function saveCoverage(page: Page) {
  const coverage = await page.evaluate(() => (window as unknown as { __coverage__?: Record<string, Hits> }).__coverage__);
  if (!coverage) return;
  mkdirSync('coverage/e2e', { recursive: true });
  const saved = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, Hits>) : {};
  for (const [path, data] of Object.entries(coverage)) {
    const previous = saved[path];
    if (!previous) {
      saved[path] = data;
      continue;
    }
    for (const id of Object.keys(data.s)) previous.s[id] = (previous.s[id] ?? 0) + data.s[id];
    for (const id of Object.keys(data.f)) previous.f[id] = (previous.f[id] ?? 0) + data.f[id];
    for (const id of Object.keys(data.b)) {
      previous.b[id] = data.b[id].map((hits, i) => (previous.b[id]?.[i] ?? 0) + hits);
    }
  }
  writeFileSync(FILE, JSON.stringify(saved));
}
