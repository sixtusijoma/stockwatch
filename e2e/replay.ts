import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, Route } from '@playwright/test';

export type Recorded = {
  recordedAt: string;
  responses: Record<string, { status: number; contentType: string; body: string }>;
};

export const FIXTURES = JSON.parse(readFileSync(join(__dirname, 'fixtures/market.json'), 'utf8')) as Recorded;

export async function replayMarket(page: Page, recorded: Recorded = FIXTURES) {
  await page.clock.install({ time: new Date(recorded.recordedAt) });
  await page.route('**/proxy?url=**', async (route: Route) => {
    const target = new URL(route.request().url()).searchParams.get('url') ?? '';
    const hit = recorded.responses[target] ?? recorded.responses[stripCrumb(target)];
    if (!hit) {
      await route.fulfill({ status: 502, body: `No recorded response for ${target}` });
      return;
    }
    await route.fulfill({ status: hit.status, contentType: hit.contentType, body: hit.body });
  });
}

const stripCrumb = (url: string) => url.replace(/([?&])crumb=[^&]*&?/, '$1').replace(/[?&]$/, '');
