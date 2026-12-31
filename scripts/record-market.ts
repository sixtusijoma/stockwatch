/**
 * Records the live responses the phone app asks for, so Playwright can replay them on a fixed clock.
 * Run with the Expo web server already up: `npx tsx scripts/record-market.ts`
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const BASE = 'http://localhost:8081';

async function main() {
  const recordedAt = new Date().toISOString();
  const responses: Record<string, { status: number; contentType: string; body: string }> = {};
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  page.on('response', async (response) => {
    const url = response.url();
    if (!url.includes('/proxy?url=')) return;
    const target = new URL(url).searchParams.get('url');
    if (!target || responses[target]) return;
    try {
      responses[target] = {
        status: response.status(),
        contentType: response.headers()['content-type'] ?? 'text/plain',
        body: await response.text(),
      };
    } catch {
      // The page may have navigated away before the body was read.
    }
  });

  await page.goto(BASE);
  await page.getByText('Apple Inc.').waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: 'S&P 500', exact: true }).waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: 'S&P 500', exact: true }).click();
  await page.getByRole('tab', { name: '1D' }).waitFor({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.getByLabel('Back').click();
  await page.getByText('Apple Inc.').waitFor({ timeout: 20_000 });
  await page.getByText('Apple Inc.').click();
  await page.getByRole('tab', { name: '1Y' }).click();
  await page.getByRole('tab', { name: '5Y' }).click();
  await page.getByRole('tab', { name: 'P/E' }).click();
  await page.getByRole('tab', { name: 'Market Cap' }).click();
  await page.getByRole('button', { name: 'Global M2' }).click();
  await page.getByRole('button', { name: /Events/ }).click();
  for (const name of ['CPI', 'Core PCE', 'Jobs', 'GDP', 'PPI']) {
    const toggle = page.getByRole('switch', { name });
    if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click();
  }
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('tab', { name: '1Y' }).click();
  await page.waitForTimeout(4000);

  await page.goto(`${BASE}/search`);
  await page.getByLabel('Search symbols').fill('AAPL');
  await page.getByText('Apple Inc.').first().waitFor({ timeout: 20_000 });
  await page.getByLabel('Search symbols').fill('MSTR');
  await page.getByText('MSTR').first().waitFor({ timeout: 20_000 });
  await page.goto(`${BASE}/asset/MSTR`);
  await page.getByText(/Strategy/).first().waitFor({ timeout: 20_000 });
  await page.getByText('Why it’s moving').waitFor({ timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(5000);
  await page.getByRole('tab', { name: '1Y' }).click();
  await page.waitForTimeout(2000);

  await page.goto(`${BASE}/asset/BTC-USD`);
  await page.waitForTimeout(3000);
  await page.goto(`${BASE}/asset/GC=F`);
  await page.waitForTimeout(3000);
  await page.goto(`${BASE}/asset/SPY`);
  await page.getByRole('tab', { name: 'P/E' }).click();
  await page.waitForTimeout(2000);

  // Watchlist edits ask for sparks and fallbacks the starter list never requests.
  for (const url of [
    'https://fc.yahoo.com',
    'https://query1.finance.yahoo.com/v7/finance/spark?symbols=AAPL&range=1d&interval=15m',
    'https://query1.finance.yahoo.com/v7/finance/spark?symbols=AMZN,CL%3DF,GC%3DF,MSFT,NVDA,QQQ,SPY&range=1d&interval=15m',
    'https://stockanalysis.com/stocks/aapl/',
  ]) {
    await page.evaluate(async (target) => {
      await fetch(`/proxy?url=${encodeURIComponent(target)}`);
    }, url);
  }

  mkdirSync('e2e/fixtures', { recursive: true });
  writeFileSync('e2e/fixtures/market.json', JSON.stringify({ recordedAt, responses }));
  console.log(`recorded ${Object.keys(responses).length} responses at ${recordedAt}`);
  await browser.close();
}

void main();
