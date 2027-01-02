# StockWatch

StockWatch is a dark-mode iPhone watchlist for US stocks, ETFs, crypto and commodities, with live price ticks, extended-hours quotes, and charts that show valuation, money supply and market events in one place.

<img src="docs/screenshots/watchlist.png" alt="StockWatch watchlist with the market header" width="250">

## Why I made this

I wanted one fast, dark-mode mobile watchlist for stocks, ETFs, crypto and commodities. I wanted live price ticks, extended-hours quotes, P/E and Global M2 overlays, and markers for macro and earnings events on the chart, without ads or clutter. StockWatch puts all of that on one screen.

## What it does

- **Watchlists.** Keep several lists of stocks, ETFs, crypto and commodities. Swipe a row to remove it, long press to reorder, or use Edit list to rename, reorder and remove. Lists are saved on the phone.
- **Customizable market header.** A strip of indexes, commodities, bonds, bitcoin and currencies sits above the list, with whether US markets are open. Tap Edit to add, remove or drag-reorder the symbols in it.
- **Live price ticks.** Prices stream over Yahoo Finance's WebSocket. When a price changes, only the digits that changed flash green or red, then fade back over about a second.
- **Extended hours.** Stocks show pre-market, after-hours and overnight prices and changes under the regular price, and the 1D chart includes extended hours.
- **Charts from 1D to ALL.** Drag across a chart to inspect any point. Switch between Price, Trailing P/E and Market Cap, and overlay Global M2 on charts of about six months or longer. The current Forward P/E is shown next to trailing P/E. Market cap is also listed in Stats.
- **Event markers.** Fed hikes and cuts, earnings, CPI, core PCE, jobs, GDP and PPI are drawn as vertical lines on the day each came out. A Fed hike is a red dashed line and a cut is green. Tap a line for details, including the fiscal quarter and revenue against the estimate, such as `Beat · Revenue $28.2B vs $26.4B est.`. Macro releases show the headline against the consensus when Investing.com published one, such as `Hotter · CPI +0.4% vs +0.3% est.` or `Miss · Payrolls −6K vs +92K est.`. A Fed hike or cut is compared with the expected rate the same way.
- **Why it's moving.** When a stock makes an unusually large move and a headline clearly explains it, the app shows that headline.
- **One price everywhere.** The watchlist, market header and detail page read from one shared live price store, so the same symbol shows the same price on every screen.
- **Search.** Find stocks, ETFs, crypto and commodities by symbol or name.

## How it works

StockWatch is an Expo app written in TypeScript. It needs no account and no API keys. Prices come from Yahoo Finance: live ticks arrive over a WebSocket, and HTTP requests fill in quotes, charts and sparklines, and act as a fallback when the socket is not connected. Every price goes into a shared live price book that only accepts a newer timestamp, so a slower response never overwrites a fresher tick.

Trailing P/E is worked out from diluted EPS in SEC EDGAR filings. Market cap uses Yahoo’s figure, and the market-cap chart uses shares outstanding from those same filings when they exist. Forward P/E comes from analyst estimates. Earnings, Fed decisions and macro releases come from SEC filings, the Federal Reserve, FRED and ALFRED. Consensus forecasts come from Investing.com, and Global M2 combines money supply figures for the US, euro area, Japan and China. React Query caches these downloads, and Expo Router screens draw the lists and SVG charts.

```mermaid
flowchart LR
  WS[Yahoo Finance WebSocket] --> Book[Shared live price book]
  HTTP[Yahoo Finance HTTP quotes, charts, spark] --> Book
  HTTP --> RQ[React Query cache]
  SEC[SEC EDGAR] --> RQ
  MACRO[Fed, FRED, ALFRED macro releases] --> RQ
  M2[Global M2 feeds] --> RQ
  Book --> Screens[Expo Router screens]
  RQ --> Screens
  Screens --> Charts[SVG charts and event markers]
```

All data comes from free public sources. Yahoo's prices can lag the exchange by up to 15 minutes, and its endpoints are unofficial and could change.

## Screenshots

<table>
  <tr>
    <td><img src="docs/screenshots/live-tick-flash.png" alt="Changed digits flashing green on a live tick" width="250"></td>
    <td><img src="docs/screenshots/events.png" alt="One-year chart with Fed decision and earnings lines" width="250"></td>
    <td><img src="docs/screenshots/pe-m2.png" alt="Trailing P/E chart with the Global M2 overlay" width="250"></td>
    <td><img src="docs/screenshots/earnings.png" alt="Earnings details with compact revenue figures" width="250"></td>
  </tr>
  <tr>
    <td align="center">Live tick flash</td>
    <td align="center">Fed and earnings events</td>
    <td align="center">Trailing P/E with Global M2</td>
    <td align="center">Earnings beat or miss</td>
  </tr>
</table>

## What you need

- Node 22.13 or newer
- npm
- **Expo Go** on your iPhone, from the App Store. The app uses Expo SDK 58, the version the App Store's Expo Go runs.
- Optional: the EAS CLI, only if you want to publish updates with EAS Update

## Getting started

1. Clone the repo and install dependencies:

   ```bash
   git clone https://github.com/sixtusijoma/stockwatch.git
   cd stockwatch
   npm install
   ```

2. Start the development server:

   ```bash
   npx expo start
   ```

3. Open the iPhone's Camera, point it at the QR code in the terminal, and tap the Expo Go banner. The phone and computer should be on the same Wi-Fi.

If the phone can't reach the computer, which is common on office and guest Wi-Fi, stop the server and run `npx expo start --tunnel` instead. Accept the offer to install `@expo/ngrok`.

### Run it in a browser

```bash
npm run web
```

Browsers refuse direct requests to most of these data sources, so the development server relays them through `scripts/dev-proxy.js`. The phone app calls the sources directly and never uses the relay.

The app is built for iPhone. On Android, the SEC and Google News refuse requests from Expo Go.

## Project structure

- `src/app`: screens (watchlist, asset detail, edit list, search)
- `src/ui`: components, including the charts, market header and flashing prices
- `src/state`: saved watchlists and chart settings, and the live price store
- `src/data`: downloads and the live stream from each source
- `src/logic`: calculations, with no network or UI
- `e2e`: phone-sized Playwright tests and recorded market data
- `scripts`: the web relay, coverage report and macro history refresh

## Tests

```bash
npm test                    # unit tests
npm run test:coverage       # unit tests plus every app source file, including untested ones
npm run test:e2e            # phone-sized Playwright tests against recorded market data
npm run test:coverage:full  # unit and end-to-end coverage together
npm run typecheck           # tsc --noEmit
npm run lint                # eslint . --max-warnings 0
npm run macro:update        # optional: refreshes the release history in src/data/macro-history.json
```
