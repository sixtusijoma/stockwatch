import { expect, test, type Page } from '@playwright/test';
import { saveCoverage } from './coverage';
import { FIXTURES, replayMarket } from './replay';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.afterEach(async ({ page }) => {
  await saveCoverage(page);
});

const appleRow = (page: Page) => page.getByRole('button', { name: /^AAPL Apple Inc\./ });

async function openApp(page: Page) {
  await replayMarket(page);
  await page.goto('/');
  await expect(page.getByText('Essentials')).toBeVisible();
}

async function openApple(page: Page) {
  await openApp(page);
  await appleRow(page).click();
  await expect(page.getByRole('tab', { name: '1D' })).toBeVisible();
}

async function refocus(page: Page) {
  await page.evaluate(() => {
    const set = (state: 'hidden' | 'visible') => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
      window.dispatchEvent(new Event('visibilitychange'));
    };
    set('hidden');
    set('visible');
  });
}

test('watchlist CRUD persists across a reload', async ({ page }) => {
  await openApp(page);
  await expect(appleRow(page)).toBeVisible();

  await page.getByLabel('Essentials. Switch list').click();
  await page.getByRole('button', { name: 'New list' }).click();
  await page.getByLabel('List name').fill('Tech');
  await page.getByRole('button', { name: 'Create list' }).click();
  await expect(page.getByLabel('Tech. Switch list')).toBeVisible();
  await expect(page.getByText('Nothing here yet')).toBeVisible();

  await page.getByLabel('Search').click();
  await page.getByLabel('Search symbols').fill('AAPL');
  await page.getByRole('button', { name: 'Add Apple Inc.' }).click();
  await page.getByText('Done').click();
  await expect(appleRow(page)).toBeVisible();

  await page.getByLabel('Edit list').click();
  await page.getByLabel('List name').fill('Core');
  await page.getByLabel('List name').blur();
  await page.getByLabel('Close').click();
  await expect(page.getByLabel('Core. Switch list')).toBeVisible();

  await saveCoverage(page);
  await page.reload();
  await expect(page.getByLabel('Core. Switch list')).toBeVisible();
  await expect(page.getByRole('button', { name: /^AAPL/ })).toBeVisible();

  await page.getByLabel('Edit list').click();
  await page.getByRole('button', { name: 'Delete list' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByLabel('Essentials. Switch list')).toBeVisible();
  await saveCoverage(page);
});

test('search finds a stock and opens it', async ({ page }) => {
  await openApp(page);
  await page.getByLabel('Search').click();
  await page.getByLabel('Search symbols').fill('AAPL');
  await page.getByRole('button', { name: 'Open Apple Inc.' }).click();
  await expect(page.getByRole('tab', { name: '1D' })).toBeVisible();
});

test('timeframe, Price, P/E and M2 toggles work on the chart', async ({ page }) => {
  await openApple(page);
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText('Past year')).toBeVisible();
  await page.getByRole('tab', { name: '5Y' }).click();
  await expect(page.getByText('Past 5 years')).toBeVisible();
  await page.getByRole('tab', { name: 'P/E' }).click();
  await expect(page.getByText(/Trailing P\/E ·/)).toBeVisible();
  await page.getByRole('button', { name: 'Global M2' }).click();
  await expect(page.getByText(/M2 of the US|Loading money supply|too short/)).toBeVisible();
  await page.getByRole('tab', { name: 'Price' }).click();
  await expect(page.getByText('Past 5 years')).toBeVisible();
  await page.getByRole('button', { name: 'Global M2' }).click();
  await expect(page.getByText('Past 5 years')).toBeVisible();
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText('Past year')).toBeVisible();
});

test('vertical event lines open details on tap', async ({ page }) => {
  await openApple(page);
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText('Past year')).toBeVisible();
  await expect(page.getByText('Fed decisions')).toBeVisible();
  const chart = page.getByLabel(/Chart\. Drag to inspect/);
  const box = await chart.boundingBox();
  expect(box).toBeTruthy();
  let opened = false;
  for (let i = 1; i < 24 && !opened; i++) {
    await page.touchscreen.tap(box!.x + (box!.width * i) / 24, box!.y + box!.height / 2);
    opened = await page.getByText(/Announced|Released/).isVisible().catch(() => false);
  }
  expect(opened).toBe(true);
  await expect(page.getByText(/on this chart/)).toBeVisible();
});

test('shows Forward P/E next to trailing P/E for a stock', async ({ page }) => {
  await openApple(page);
  await expect(page.getByText('P/E, trailing 12 months')).toBeVisible();
  await expect(page.getByText('P/E, forward')).toBeVisible();
  await expect(page.getByText('32.7x')).toBeVisible();
  await page.getByRole('tab', { name: 'P/E' }).click();
  await expect(page.getByText(/Trailing P\/E ·/)).toBeVisible();
});

test('explains a large move when news clearly accounts for it', async ({ page }) => {
  await replayMarket(page);
  await page.goto('/asset/MSTR');
  await expect(page.getByText('Strategy Inc')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Why it’s moving')).toBeVisible({ timeout: 20_000 });
});

test('keeps the chart when a background refresh fails', async ({ page }) => {
  await openApple(page);
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText('Past year')).toBeVisible();
  await expect(page.getByLabel(/Chart\. Drag to inspect/)).toBeVisible();

  await page.unroute('**/proxy?url=**');
  await page.route('**/proxy?url=**', async (route) => {
    const target = new URL(route.request().url()).searchParams.get('url') ?? '';
    if (target.includes('/v8/finance/chart/AAPL') && target.includes('range=1y')) {
      await route.fulfill({ status: 503, body: 'unavailable' });
      return;
    }
    const hit = FIXTURES.responses[target];
    if (!hit) {
      await route.fulfill({ status: 502, body: `No recorded response for ${target}` });
      return;
    }
    await route.fulfill({ status: hit.status, contentType: hit.contentType, body: hit.body });
  });

  await page.clock.fastForward(6 * 60 * 1000);
  await refocus(page);

  await expect(page.getByLabel(/Chart\. Drag to inspect/)).toBeVisible();
  await expect(page.getByText('This chart didn’t load')).toHaveCount(0);
  await expect(page.getByText('Not updated. Tap to retry.')).toBeVisible({ timeout: 20_000 });

  await page.unroute('**/proxy?url=**');
  await replayMarket(page);
  await page.getByLabel('Not updated. Tap to retry.').click();
  await expect(page.getByText('Not updated. Tap to retry.')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByLabel(/Chart\. Drag to inspect/)).toBeVisible();
});

test('search suggestions, commodities and a failed lookup', async ({ page }) => {
  await openApp(page);
  await page.getByLabel('Search').click();
  await expect(page.getByText('Stocks')).toBeVisible();
  await expect(page.getByText('Adding to Essentials')).toBeVisible();
  await page.getByLabel('Search symbols').fill('gold');
  await expect(page.getByRole('button', { name: 'Open Gold' })).toBeVisible();
  await page.getByLabel('Clear search').click();
  await expect(page.getByText('Crypto', { exact: true })).toBeVisible();
  await page.getByLabel('Search symbols').fill('zzzxxyy');
  await expect(page.getByText('Search didn’t load')).toBeVisible();
  await page.getByText('Done').click();
  await expect(page.getByLabel('Essentials. Switch list')).toBeVisible();
});

test('funds, coins and futures have no P/E', async ({ page }) => {
  await replayMarket(page);
  await page.goto('/asset/SPY');
  await expect(page.getByText('SPDR S&P 500')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('P/E, forward')).toHaveCount(0);
  await page.getByRole('tab', { name: 'P/E' }).click();
  await expect(page.getByText('No P/E history for ETFs')).toBeVisible();

  await page.goto('/asset/BTC-USD');
  await expect(page.getByText('Bitcoin')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: 'P/E' }).click();
  await expect(page.getByText('No P/E for crypto')).toBeVisible();

  await page.goto('/asset/GC=F');
  await expect(page.getByText('Gold')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: 'P/E' }).click();
  await expect(page.getByText('No P/E for commodities')).toBeVisible();
});

test('event categories, money supply and saving', async ({ page }) => {
  await openApple(page);
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText('Past year')).toBeVisible();

  await page.getByRole('button', { name: /Events/ }).click();
  await expect(page.getByText('Events on the chart')).toBeVisible();
  await page.getByRole('switch', { name: 'CPI' }).click();
  await page.getByRole('switch', { name: 'Core PCE' }).click();
  await page.getByRole('switch', { name: 'Jobs, GDP, PPI' }).click();
  await page.getByLabel('Close').click();
  await expect(page.getByText('Events on the chart')).toHaveCount(0);
  await expect(page.getByText('CPI', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Global M2' }).click();
  await expect(page.getByText(/M2 of the US/)).toBeVisible();
  await page.getByText('What’s covered').click();
  await expect(page.getByText('What Global M2 covers')).toBeVisible();
  await expect(page.getByText('Euro area', { exact: true })).toBeVisible();
  await page.getByLabel('Close').click();

  await page.getByLabel('Save to lists').click();
  await expect(page.getByText('Save to lists')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Essentials' }).click();
  await page.getByRole('button', { name: 'New list' }).click();
  await expect(page.getByLabel('List name')).toBeVisible();
  await page.getByLabel('Close').click();
});

test('a chart that never loaded can be retried, and the watchlist says when prices fail', async ({ page }) => {
  await replayMarket(page);
  await page.route('**/proxy?url=**', async (route) => {
    const target = new URL(route.request().url()).searchParams.get('url') ?? '';
    if (target.includes('/v7/finance/spark')) {
      await route.fulfill({ status: 503, body: 'unavailable' });
      return;
    }
    await route.fallback();
  });
  await page.goto('/');
  await expect(page.getByText('Prices didn’t load. Check your connection.')).toBeVisible({ timeout: 20_000 });

  await page.unroute('**/proxy?url=**');
  await replayMarket(page);
  await page.goto('/asset/AAPL');
  await expect(page.getByRole('tab', { name: '1D' })).toBeVisible({ timeout: 20_000 });
  await page.unroute('**/proxy?url=**');
  await page.route('**/proxy?url=**', async (route) => {
    const target = new URL(route.request().url()).searchParams.get('url') ?? '';
    if (target.includes('/v8/finance/chart/AAPL') && target.includes('range=1y')) {
      await route.fulfill({ status: 503, body: 'unavailable' });
      return;
    }
    const hit = FIXTURES.responses[target] ?? FIXTURES.responses[target.replace(/([?&])crumb=[^&]*&?/, '$1').replace(/[?&]$/, '')];
    if (!hit) {
      await route.fulfill({ status: 502, body: `No recorded response for ${target}` });
      return;
    }
    await route.fulfill({ status: hit.status, contentType: hit.contentType, body: hit.body });
  });
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText('This chart didn’t load')).toBeVisible({ timeout: 20_000 });
  await page.unroute('**/proxy?url=**');
  await replayMarket(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Past year')).toBeVisible({ timeout: 20_000 });
});

test('editing a list can rename, reorder, remove and keep it', async ({ page }) => {
  await openApp(page);
  await page.getByLabel('Edit list').click();
  await expect(page.getByText('Edit list')).toBeVisible();
  await page.getByLabel('List name').fill('');
  await page.getByLabel('List name').blur();
  await expect(page.getByLabel('List name')).toHaveValue('Essentials');
  await page.getByLabel('Move NVDA up').click();
  await page.getByLabel('Remove AAPL').click();
  await expect(page.getByLabel('Remove AAPL')).toHaveCount(0);
  await page.getByLabel('Close').click();
  await expect(page.getByRole('button', { name: /^NVDA/ })).toBeVisible();

  await page.getByLabel('Essentials. Switch list').click();
  await page.getByRole('button', { name: 'New list' }).click();
  await page.getByLabel('List name').fill('Temp');
  await page.getByRole('button', { name: 'Create list' }).click();
  await expect(page.getByText('Nothing here yet')).toBeVisible();
  await page.getByLabel('Edit list').click();
  await expect(page.getByText('This list is empty')).toBeVisible();
  await page.getByRole('button', { name: 'Delete list' }).click();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await expect(page.getByRole('button', { name: 'Delete list' })).toBeVisible();
  await page.getByLabel('Close').click();
});

test('dragging the chart inspects a point, including on a down day', async ({ page }) => {
  await openApple(page);
  const chart = page.getByLabel(/Chart\. Drag to inspect/);
  const box = await chart.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + box!.width * 0.8, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * 0.3, box!.y + box!.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByLabel(/Chart\. Drag to inspect/)).toBeVisible();

  await page.getByLabel('Back').click();
  await expect(page.getByRole('button', { name: /^CL/ })).toBeVisible();
  await expect(page.getByText('−0.44%')).toBeVisible();
});

test.describe('dark appearance', () => {
  test.use({ colorScheme: 'dark' });
  test('opens the watchlist in dark mode', async ({ page }) => {
    await openApp(page);
    await expect(appleRow(page)).toBeVisible();
  });
});
