import { expect, test, type Page } from '@playwright/test';
import { saveCoverage } from './coverage';
import { FIXTURES, replayMarket, sendPriceTick } from './replay';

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

test('watchlist shows market status and opens a header index', async ({ page }) => {
  await openApp(page);
  await expect(page.getByText('U.S. MARKETS CLOSED')).toBeVisible();
  await expect(page.getByLabel('Market indexes and commodities')).toBeVisible();
  await expect(page.getByRole('button', { name: 'S&P 500', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gold', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bitcoin', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'S&P 500', exact: true }).click();
  await expect(page.getByText('S&P 500', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '1D' })).toBeVisible();
  await page.getByRole('tab', { name: 'P/E' }).click();
  await expect(page.getByText('No P/E for indexes')).toBeVisible();
});

test('swiping a watchlist row reveals Remove, and a long press reorders', async ({ page }) => {
  await openApp(page);
  const apple = appleRow(page);
  const box = await apple.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + box!.width - 24, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + 36, box!.y + box!.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Remove AAPL from list' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove AAPL from list' }).click();
  await expect(appleRow(page)).toHaveCount(0);

  await page.reload();
  await expect(appleRow(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^NVDA NVIDIA/ })).toBeVisible();

  const nvda = page.getByRole('button', { name: /^NVDA NVIDIA/ });
  const nvdaBox = await nvda.boundingBox();
  expect(nvdaBox).toBeTruthy();
  await page.mouse.move(nvdaBox!.x + 40, nvdaBox!.y + nvdaBox!.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(450);
  await page.mouse.move(nvdaBox!.x + 40, nvdaBox!.y + nvdaBox!.height / 2 + 80, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: /^MSFT Microsoft/ })).toBeVisible();
  const msft = await page.getByRole('button', { name: /^MSFT Microsoft/ }).boundingBox();
  const moved = await page.getByRole('button', { name: /^NVDA NVIDIA/ }).boundingBox();
  expect(msft && moved && msft.y < moved.y).toBe(true);
  await saveCoverage(page);
  await page.reload();
  await expect(page.getByRole('button', { name: /^MSFT Microsoft/ })).toBeVisible();
  const msftAfter = await page.getByRole('button', { name: /^MSFT Microsoft/ }).boundingBox();
  const nvdaAfter = await page.getByRole('button', { name: /^NVDA NVIDIA/ }).boundingBox();
  expect(msftAfter && nvdaAfter && msftAfter.y < nvdaAfter.y).toBe(true);
});

test('scrubbing an event line keeps the chart in place and shows Fed and earnings details', async ({ page }) => {
  await openApple(page);
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText('Past year')).toBeVisible();
  await expect(page.getByText(/Fed (hike|cut|hold)/).first()).toBeVisible();
  await expect(page.getByText('Loading Earnings…')).toHaveCount(0);
  await expect(page.getByText('Earnings', { exact: true })).toBeVisible();

  const chart = page.getByLabel(/Chart\. Drag to inspect/);
  const before = await chart.boundingBox();
  expect(before).toBeTruthy();

  let sawFed = false;
  let sawEarnings = false;
  await page.mouse.move(before!.x + 8, before!.y + before!.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 28; i++) {
    await page.mouse.move(before!.x + (before!.width * i) / 28, before!.y + before!.height / 2);
    const during = await chart.boundingBox();
    expect(during!.y).toBe(before!.y);
    sawFed = sawFed || (await page.getByText(/Fed (held rates|cut|raised) .*·/).isVisible().catch(() => false));
    sawEarnings = sawEarnings || (await page.getByText(/Revenue \$/).isVisible().catch(() => false));
  }
  await page.mouse.up();
  expect(sawFed).toBe(true);
  expect(sawEarnings).toBe(true);
  const after = await chart.boundingBox();
  expect(after!.y).toBe(before!.y);
});

test('event sheet next and previous stay open on tap', async ({ page }) => {
  await openApple(page);
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText('Past year')).toBeVisible();
  const chart = page.getByLabel(/Chart\. Drag to inspect/);
  const box = await chart.boundingBox();
  expect(box).toBeTruthy();
  let opened = false;
  for (let i = 1; i < 24 && !opened; i++) {
    await page.touchscreen.tap(box!.x + (box!.width * i) / 24, box!.y + box!.height / 2);
    opened = await page.getByText(/on this chart/).isVisible().catch(() => false);
  }
  expect(opened).toBe(true);
  const first = await page.getByText(/on this chart/).textContent();
  await page.getByLabel('Next event').click();
  await expect(page.getByText(/on this chart/)).toBeVisible();
  await expect(page.getByLabel('Dismiss')).toBeVisible();
  await page.getByLabel('Previous event').click();
  await expect(page.getByText(/on this chart/)).toBeVisible();
  expect(first).toBeTruthy();
});

test('earnings sheet shows beat or miss and revenue against the estimate', async ({ page }) => {
  await openApple(page);
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText('Loading Earnings…')).toHaveCount(0);
  await expect(page.getByText('Earnings', { exact: true })).toBeVisible();
  const chart = page.getByLabel(/Chart\. Drag to inspect/);
  const box = await chart.boundingBox();
  expect(box).toBeTruthy();
  let opened = false;
  for (let i = 1; i < 28 && !opened; i++) {
    await page.touchscreen.tap(box!.x + (box!.width * i) / 28, box!.y + box!.height / 2);
    opened = await page.getByText(/on this chart/).isVisible().catch(() => false);
  }
  expect(opened).toBe(true);
  for (let i = 0; i < 12; i++) {
    if (await page.getByText(/Revenue \$/).isVisible().catch(() => false)) break;
    const next = page.getByLabel('Next event');
    if (await next.isDisabled()) break;
    await next.click();
  }
  await expect(page.getByText(/Q[1-4] earnings/)).toBeVisible();
  await expect(page.getByText(/Revenue \$/)).toBeVisible();
  await expect(page.getByText(/EPS \$/)).toHaveCount(0);
  await expect(page.getByText(/\$\d+(\.\d+)?[TBMK] vs \$\d+(\.\d+)?[TBMK] est\./)).toBeVisible();
  const revenue = page.getByText(/\$\d+(\.\d+)?[TBMK]/).first();
  await expect(revenue).toBeVisible();
  expect(await revenue.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await expect(page.getByText(/\$\d{1,3}(,\d{3}){2,}/)).toHaveCount(0);
});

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
  await page.getByRole('button', { name: 'Close', exact: true }).click();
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
  await expect(page.getByText(/Fed (hike|cut|hold)/).first()).toBeVisible();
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

test('shows market cap on a stock and charts it across timeframes', async ({ page }) => {
  await openApple(page);
  await expect(page.getByText('Market cap', { exact: true })).toBeVisible();
  await expect(page.getByText(/\$\d+(\.\d+)?T/)).toBeVisible();
  await page.getByRole('tab', { name: 'Market Cap' }).click();
  await expect(page.getByText(/Market cap ·/)).toBeVisible();
  await page.getByRole('tab', { name: '1Y' }).click();
  await expect(page.getByText(/Market cap · Past year/)).toBeVisible();
  const chart = page.getByLabel(/Chart\. Drag to inspect/);
  const box = await chart.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + box!.width * 0.8, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * 0.3, box!.y + box!.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByLabel(/Chart\. Drag to inspect/)).toBeVisible();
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
  await page.getByRole('switch', { name: 'Jobs' }).click();
  await page.getByRole('switch', { name: 'GDP' }).click();
  await page.getByRole('switch', { name: 'PPI' }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByText('Events on the chart')).toHaveCount(0);
  await expect(page.getByText('CPI', { exact: true })).toBeVisible();
  await expect(page.getByText('Jobs', { exact: true })).toBeVisible();
  await expect(page.getByText('GDP', { exact: true })).toBeVisible();
  await expect(page.getByText('PPI', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Global M2' }).click();
  await expect(page.getByText(/M2 of the US/)).toBeVisible();
  await page.getByText('What’s covered').click();
  await expect(page.getByText('What Global M2 covers')).toBeVisible();
  await expect(page.getByText('Euro area', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByLabel('Save to lists').click();
  await expect(page.getByText('Save to lists')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Essentials' }).click();
  await page.getByRole('button', { name: 'New list' }).click();
  await expect(page.getByLabel('List name')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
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
  await expect(page.getByLabel('Move NVDA up')).toHaveCount(0);
  await expect(page.getByLabel('Move NVDA down')).toHaveCount(0);
  const nvdaHandle = page.getByLabel('Reorder NVDA');
  const nvdaBox = await nvdaHandle.boundingBox();
  expect(nvdaBox).toBeTruthy();
  await page.mouse.move(nvdaBox!.x + nvdaBox!.width / 2, nvdaBox!.y + nvdaBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(nvdaBox!.x + nvdaBox!.width / 2, nvdaBox!.y + nvdaBox!.height / 2 - 80, { steps: 10 });
  await page.mouse.up();
  await page.getByLabel('Remove AAPL', { exact: true }).click();
  await expect(page.getByLabel('Remove AAPL', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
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
  await page.getByRole('button', { name: 'Close', exact: true }).click();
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
  await expect(page.getByRole('button', { name: /^CL Crude Oil/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^CL Crude Oil/ }).getByText('−0.44%')).toBeVisible();
});

test('customizes the market header and keeps it after a reload', async ({ page }) => {
  await openApp(page);
  await page.getByLabel('Edit markets').click();
  await expect(page.getByText('Edit markets')).toBeVisible();
  await page.getByLabel('Remove Gold').click();
  await expect(page.getByRole('button', { name: 'Gold', exact: true })).toHaveCount(0);
  const handle = page.getByLabel('Reorder S&P 500');
  const box = await handle.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2 + 70, { steps: 10 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Add Gold').click();
  await page.getByRole('button', { name: 'Find a symbol' }).click();
  await expect(page.getByText('Adding to the market header')).toBeVisible();
  await page.getByLabel('Search symbols').fill('AAPL');
  await page.getByRole('button', { name: 'Add Apple Inc.' }).click();
  await page.getByText('Done').locator('visible=true').click();
  await expect(page.getByRole('button', { name: 'Apple Inc.', exact: true })).toBeVisible();
  await saveCoverage(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Gold', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apple Inc.', exact: true })).toBeVisible();
  const dow = await page.getByRole('button', { name: 'Dow 30', exact: true }).boundingBox();
  const spx = await page.getByRole('button', { name: 'S&P 500', exact: true }).boundingBox();
  expect(dow && spx && dow.x < spx.x).toBe(true);
});

const rgb = (value: string) => value.match(/\d+/g)?.slice(0, 3).map(Number) ?? [];

test('flashes only the digits that changed on a live tick', async ({ page }) => {
  await openApple(page);
  const price = page.locator('[aria-label^="$"]').locator('visible=true').first();
  await expect(price).toBeVisible();
  const before = (await price.textContent()) ?? '';
  const numeric = Number(before.replace(/[^0-9.]/g, ''));
  const rest = await price.evaluate((node) => getComputedStyle(node).color);
  const opacityOf = (flash: typeof price) => flash.evaluate((node) => Number(getComputedStyle(node).opacity));
  sendPriceTick(page, { symbol: 'AAPL', price: numeric + 0.15, time: Date.parse(FIXTURES.recordedAt), marketHours: 1 });
  const upFlash = page.locator('[data-flash="up"]').locator('visible=true');
  await expect(upFlash).toBeVisible();
  const up = await upFlash.textContent();
  expect(up && up.length).toBeLessThan(before.length);
  const upStart = await upFlash.evaluate((node) => getComputedStyle(node).color);
  expect(upStart).not.toBe(rest);
  expect(rgb(upStart)[1]).toBeGreaterThan(rgb(upStart)[0]);
  const upStartOpacity = await opacityOf(upFlash);
  expect(upStartOpacity).toBeGreaterThan(0.45);
  await page.waitForTimeout(400);
  await expect(upFlash).toBeVisible();
  const upMidOpacity = await opacityOf(upFlash);
  expect(upMidOpacity).toBeLessThan(upStartOpacity - 0.15);
  expect(upMidOpacity).toBeGreaterThan(0.05);
  sendPriceTick(page, { symbol: 'AAPL', price: numeric - 0.2, time: Date.parse(FIXTURES.recordedAt) + 1, marketHours: 1 });
  const downFlash = page.locator('[data-flash="down"]').locator('visible=true');
  await expect(downFlash).toBeVisible();
  const downStart = await downFlash.evaluate((node) => getComputedStyle(node).color);
  expect(rgb(downStart)[0]).toBeGreaterThan(rgb(downStart)[1]);
  const downStartOpacity = await opacityOf(downFlash);
  expect(downStartOpacity).toBeGreaterThan(0.45);
  await page.waitForTimeout(400);
  await expect(downFlash).toBeVisible();
  const downMidOpacity = await opacityOf(downFlash);
  expect(downMidOpacity).toBeLessThan(downStartOpacity - 0.15);
  expect(downMidOpacity).toBeGreaterThan(0.05);
  await expect(page.locator('[data-flash]').locator('visible=true')).toHaveCount(0, { timeout: 2_000 });
  expect(await price.evaluate((node) => getComputedStyle(node).color)).toBe(rest);
});

test('shows pre-market, after hours and overnight on a stock, and not on bitcoin', async ({ page }) => {
  await replayMarket(page, FIXTURES, {
    AAPL: {
      marketState: 'PRE',
      preMarketPrice: 347.19,
      preMarketChange: 1.52,
      preMarketChangePercent: 0.44,
      preMarketTime: 1_798_300_000,
    },
  });
  await page.goto('/');
  await expect(page.getByText('Essentials')).toBeVisible();
  await expect(appleRow(page).getByText('Pre +0.44%')).toBeVisible();
  await appleRow(page).click();
  await expect(page.getByLabel('Pre-market $347.19')).toBeVisible();

  await replayMarket(page, FIXTURES, {
    AAPL: {
      marketState: 'POST',
      postMarketPrice: 345.15,
      postMarketChange: -0.52,
      postMarketChangePercent: -0.15,
      postMarketTime: 1_798_310_000,
    },
  });
  await page.goto('/');
  await expect(appleRow(page).getByText('AH −0.15%')).toBeVisible();
  await page.goto('/asset/AAPL');
  await expect(page.getByText('After hours')).toBeVisible();

  await replayMarket(page, FIXTURES, {
    AAPL: {
      marketState: 'OVERNIGHT',
      overnightMarketPrice: 346.05,
      overnightMarketChange: 0.38,
      overnightMarketChangePercent: 0.11,
      overnightMarketTime: 1_798_320_000,
    },
    'BTC-USD': {
      marketState: 'OVERNIGHT',
      overnightMarketPrice: 50_000,
      overnightMarketChange: 10,
      overnightMarketChangePercent: 0.02,
    },
  });
  await page.goto('/asset/AAPL');
  await expect(page.getByText('Overnight')).toBeVisible();
  await page.goto('/asset/BTC-USD');
  await expect(page.getByText('Bitcoin')).toBeVisible();
  await expect(page.getByText('Overnight')).toHaveCount(0);
  await expect(page.getByText('Pre-market')).toHaveCount(0);
  await expect(page.getByText('After hours')).toHaveCount(0);
});

test.describe('dark appearance', () => {
  test.use({ colorScheme: 'dark' });
  test('opens the watchlist in dark mode', async ({ page }) => {
    await openApp(page);
    await expect(appleRow(page)).toBeVisible();
    await expect(page.getByText('U.S. MARKETS CLOSED')).toBeVisible();
    await expect(page.getByRole('button', { name: 'S&P 500', exact: true })).toBeVisible();
  });
});
