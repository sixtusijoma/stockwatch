# StockWatch

A phone app for following US stocks, ETFs, crypto and major commodities. Watchlists are saved on the
phone. All data comes from free public sources, with no accounts or keys.

- A Yahoo Finance-style header of indexes, commodities, bitcoin and the euro, with whether US markets are open. Edit the strip to add, remove or reorder symbols
- Live prices with a chart you can drag to inspect, from one day to all time. Ticks flash only the digits that changed, and stocks show pre-market, after-hours and overnight prints
- Trailing P/E over time for US companies, worked out from their SEC filings, with current Forward P/E beside it
- A global M2 line over any chart of about six months or longer
- Fed decisions, earnings, CPI, core PCE, jobs, GDP and PPI, drawn as vertical lines on the day each came out
- "Why it's moving": the headline behind an unusually large move, shown only when one clearly explains it

## Run it on an iPhone

You need Node 22.13 or newer on your computer, and the phone on the same Wi-Fi.

1. Install **Expo Go** from the App Store.
2. On the computer:

   ```bash
   git clone https://github.com/sixtusijoma/stockwatch.git
   cd stockwatch
   npm install
   npx expo start
   ```

3. Open the iPhone's Camera, point it at the QR code in the terminal, and tap the Expo Go banner.

If the phone can't reach the computer, which is common on office and guest Wi-Fi, stop the server and
run `npx expo start --tunnel` instead. Accept the offer to install `@expo/ngrok`.

The app uses Expo SDK 58, which is the version the App Store's Expo Go runs.

## Run it in a browser

```bash
npm run web
```

Browsers refuse direct requests to most of these data sources, so the development server relays them
through `scripts/dev-proxy.js`. The phone app calls the sources directly and never uses the relay.

## Where the data comes from

| Data | Source |
| --- | --- |
| Prices, charts, search, live ticks, extended hours | Yahoo Finance |
| Trailing P/E | Diluted EPS in SEC filings, adjusted for splits |
| Forward P/E | Yahoo Finance analyst estimates, with StockAnalysis as a fallback. Current figure only |
| Earnings dates | SEC 8-K filings that report results |
| Earnings beat or miss, revenue | Yahoo Finance quarterly results; StockAnalysis for older revenue; Finviz when it still publishes the revenue consensus |
| Fed decisions | Federal Reserve calendar, and target rates from FRED |
| CPI, core PCE, jobs, GDP, PPI | ALFRED, with figures as first released |
| M2 | Federal Reserve, European Central Bank, Bank of Japan, and People's Bank of China figures republished by Eastmoney |
| Exchange rates for M2 | FRED |
| News | Yahoo Finance, Google News and SEC 8-K filings |

### What it can't show

- **P/E history for ETFs, crypto and commodities.** Funds have no free EPS history, and the others have no earnings.
- **A Forward P/E chart.** Free sources publish today’s Forward P/E, and some publish yearly snapshots, but not a continuous history that can sit on this chart. The P/E chart is trailing P/E.
- **P/E for most foreign companies, and some with several share classes** such as Visa and Berkshire
  Hathaway. Their SEC data has no quarterly diluted EPS.
- **P/E while a company's last four quarters add up to a loss.** The chart leaves a gap.
- **P/E on the day of an earnings release.** It changes when the 10-Q or 10-K is filed, which can be weeks later.
- **Money supply for the whole world.** The M2 line covers the US, euro area, Japan and China, from 2008.
- **Older events.** Fed, CPI, jobs and GDP markers start in 1994, core PCE in 2000 and PPI in 2014.

Yahoo's prices can lag the exchange by up to 15 minutes. Its endpoints are unofficial and could change.
The app is built for iPhone. On Android, the SEC and Google News refuse requests from Expo Go.

## Development

```bash
npm test                # unit tests
npm run test:coverage   # unit tests plus every app source file, including untested ones
npm run test:e2e        # phone-sized Playwright tests against recorded market data
npm run test:coverage:full  # unit and end-to-end coverage together; prints line % and branch %
npm run typecheck
npm run lint
npm run macro:update    # refreshes the release history shipped in src/data/macro-history.json
```

The app downloads releases newer than the shipped history by itself, so `macro:update` is optional.

- `src/app` – screens
- `src/ui` – components
- `src/state` – saved watchlists and chart settings, and the reducers behind sheets, dragging and deleting
- `src/data` – downloads from each source
- `src/logic` – calculations, with no network or UI
