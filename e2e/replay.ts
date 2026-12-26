import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, Route } from '@playwright/test';
import { encodePricingData, type PricingTick } from '../src/logic/pricing-data';
import { recordedResponse, type QuotePatch } from './recorded';

export type Recorded = {
  recordedAt: string;
  responses: Record<string, { status: number; contentType: string; body: string }>;
};

export const FIXTURES = JSON.parse(readFileSync(join(__dirname, 'fixtures/market.json'), 'utf8')) as Recorded;

const streams = new WeakMap<Page, { send: (payload: string) => void }[]>();

export async function replayMarket(page: Page, recorded: Recorded = FIXTURES, patches: QuotePatch = {}) {
  await page.clock.install({ time: new Date(recorded.recordedAt) });
  await page.route('**/proxy?url=**', async (route: Route) => {
    const target = new URL(route.request().url()).searchParams.get('url') ?? '';
    const hit = recordedResponse(recorded, target, patches);
    if (!hit) {
      await route.fulfill({ status: 502, body: `No recorded response for ${target}` });
      return;
    }
    await route.fulfill({ status: hit.status, contentType: hit.contentType, body: hit.body });
  });
  const sockets: { send: (payload: string) => void }[] = [];
  streams.set(page, sockets);
  await page.routeWebSocket(/streamer\.finance\.yahoo\.com/, (ws) => {
    sockets.push(ws);
    ws.onMessage(() => {
      // Subscriptions are acknowledged by sending ticks from the test.
    });
  });
}

export function sendPriceTick(page: Page, tick: PricingTick) {
  const payload = JSON.stringify({ type: 'pricing', message: encodePricingData(tick) });
  for (const socket of streams.get(page) ?? []) socket.send(payload);
}
