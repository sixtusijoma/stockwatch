import { useLocalSearchParams } from 'expo-router';
import { useEffect, useReducer, type Dispatch } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  useCatalyst,
  useEvents,
  useForwardPe,
  useGlobalM2,
  useHistory,
  useQuote,
  useShareCounts,
  useTrailingEps,
  type EventResult,
} from '../../data/queries';
import { endAtLastTrade, isIntraday, type PriceChart } from '../../data/yahoo';
import { displaySymbol, isBtcQuoted, KIND_LABELS } from '../../logic/assets';
import { buildScale } from '../../logic/chart-scale';
import { chartView, type ChartMode } from '../../logic/chart-view';
import { formatCompact, formatDateTime, formatMarketCap, formatQuote, formatRatio } from '../../logic/format';
import { m2Overlay, type M2Overlay } from '../../logic/m2';
import { categoriesFor, placeMarkers, type PlacedMarker } from '../../logic/markers';
import { peSeries } from '../../logic/pe';
import { asLoadable, TIMEFRAMES, type Loadable, type Quote, type Timeframe } from '../../logic/types';
import { useLiveQuote, useLiveWatch } from '../../state/live';
import { assetSheetReducer, NO_SHEET, type AssetSheet, type AssetSheetAction } from '../../state/screen-state';
import { useSaved } from '../../state/store';
import { EventsSheet, M2Sheet, MarkerSheet, SaveSheet } from '../../ui/asset-sheets';
import { CatalystCard } from '../../ui/catalyst-card';
import { ChartPanel } from '../../ui/chart-panel';
import { Button, IconButton, Loading, Notice, Pill, Segments } from '../../ui/controls';
import { EventLegend } from '../../ui/event-lanes';
import { EVENT_LABELS } from '../../ui/event-text';
import { leave } from '../../ui/leave';
import { NewListForm } from '../../ui/new-list-form';
import { Screen } from '../../ui/screen';
import { Sheet } from '../../ui/sheet';
import { AppText } from '../../ui/text';
import { GUTTER, useColors, useColumnWidth } from '../../ui/theme';

const MODES: { value: ChartMode; label: string }[] = [
  { value: 'price', label: 'Price' },
  { value: 'pe', label: 'P/E' },
  { value: 'cap', label: 'Market Cap' },
];

/** Keeps the dot on the latest price clear of the screen edge. */
const END_DOT_ROOM = 12;

export default function AssetScreen() {
  const { symbol } = useLocalSearchParams<{ symbol: string }>();
  const colors = useColors();
  const { saved } = useSaved();
  const [sheet, dispatchSheet] = useReducer(assetSheetReducer, NO_SHEET);
  const quote = useQuote(symbol);
  useLiveWatch('asset', [symbol]);
  const closeSheet = () => dispatchSheet({ type: 'close' });
  const isSaved = saved.lists.some((list) => list.symbols.includes(symbol));

  return (
    <Screen>
      <View style={styles.nav}>
        <IconButton
          icon="chevron-back"
          label="Back"
          onPress={leave}
        />
        <AppText weight="semibold">{displaySymbol(symbol)}</AppText>
        <IconButton
          icon={isSaved ? 'star' : 'star-outline'}
          color={isSaved ? colors.up : colors.text}
          label="Save to lists"
          onPress={() => dispatchSheet({ type: 'open', sheet: { kind: 'save' } })}
        />
      </View>

      {quote.isRefetchError && (
        <AppText size={13} color="muted" style={styles.stale}>
          Couldn’t refresh. These are the last prices received.
        </AppText>
      )}
      {quote.data && (
        <Asset
          {...quote.data}
          quoteStale={quote.isRefetchError}
          refetchQuote={() => void quote.refetch()}
          sheet={sheet}
          dispatchSheet={dispatchSheet}
        />
      )}
      {quote.isPending && <Loading />}
      {quote.isLoadingError && (
        <Notice title={`${displaySymbol(symbol)} didn’t load`} detail="Check your connection, or that Yahoo covers this symbol.">
          <Button label="Try again" onPress={() => void quote.refetch()} />
        </Notice>
      )}

      {sheet.kind === 'save' && (
        <SaveSheet symbol={symbol} onNew={() => dispatchSheet({ type: 'startNewList' })} onClose={closeSheet} />
      )}
      {sheet.kind === 'new-list' && (
        <Sheet title="New list" onClose={closeSheet}>
          <NewListForm symbols={[symbol]} onCreated={closeSheet} />
        </Sheet>
      )}
    </Screen>
  );
}

type AssetProps = {
  quote: Quote;
  day: PriceChart;
  quoteStale: boolean;
  refetchQuote: () => void;
  sheet: AssetSheet;
  dispatchSheet: Dispatch<AssetSheetAction>;
};

function Asset({ quote: raw, day, quoteStale, refetchQuote, sheet, dispatchSheet }: AssetProps) {
  const quote = useLiveQuote(raw);
  const { symbol, kind } = quote;
  const { bottom } = useSafeAreaInsets();
  const width = useColumnWidth();
  const { saved, dispatch } = useSaved();
  const { mode, timeframe } = saved.chart;
  const categories = categoriesFor(kind);
  const shown = categories.filter((category) => saved.chart.events.includes(category));

  const history = useHistory(symbol, timeframe, timeframe !== '1D');
  const trailing = useTrailingEps(symbol, kind === 'stock');
  const forward = useForwardPe(symbol, kind === 'stock');
  const shares = useShareCounts(symbol, kind === 'stock' && mode === 'cap' && !isIntraday(timeframe));
  const globalM2 = useGlobalM2(saved.chart.m2);
  const events = useEvents(symbol, shown);
  const catalyst = useCatalyst(quote);

  const view = chartView(
    mode,
    kind,
    priceFor(quote, day, timeframe, asLoadable(history), quoteStale),
    asLoadable(trailing),
    {
      shares: asLoadable(shares),
      marketCap: quote.marketCap,
      price: quote.price,
      intraday: isIntraday(timeframe),
      btcQuoted: isBtcQuoted(quote.symbol, quote.currency),
    },
  );
  const chart = view.kind === 'ready' ? { ...view, scale: buildScale(view.points, width - END_DOT_ROOM, view.session) } : view;
  const loaded = events.flatMap(({ markers }) => (markers.data !== undefined ? markers.data : []));
  const markers =
    chart.kind === 'ready'
      ? placeMarkers(loaded, chart.points, chart.scale, isIntraday(timeframe)).sort((a, b) => a.x - b.x)
      : [];

  const overlay =
    saved.chart.m2 && chart.kind === 'ready'
      ? m2Overlay(globalM2, chart.points[0].t, chart.points[chart.points.length - 1].t)
      : null;
  const selected = sheet.kind === 'marker' ? markers.findIndex((marker) => marker.id === sheet.id) : -1;
  const close = () => dispatchSheet({ type: 'close' });

  const hasMarkerLeft = sheet.kind === 'marker' && selected === -1;
  useEffect(() => {
    if (hasMarkerLeft) dispatchSheet({ type: 'markerLeft' });
  }, [hasMarkerLeft, dispatchSheet]);

  return (
    <>
      <ScrollView contentContainerStyle={{ paddingBottom: bottom + 32 }}>
        <AppText size={16} weight="medium" color="muted" style={styles.name}>
          {quote.name}
        </AppText>
        <ChartPanel
          key={`${mode}-${timeframe}`}
          quote={quote}
          timeframe={timeframe}
          view={chart}
          m2={overlay?.kind === 'ready' ? overlay.points : null}
          markers={markers}
          reserveCaption={shown.length > 0}
          selectedId={sheet.kind === 'marker' ? sheet.id : null}
          width={width}
          onRetry={(download) => {
            if (download === 'earnings') void trailing.refetch();
            else if (download === 'shares') void shares.refetch();
            else if (timeframe === '1D') refetchQuote();
            else void history.refetch();
          }}
          onSelectMarker={({ id }) => dispatchSheet({ type: 'open', sheet: { kind: 'marker', id } })}
        />
        {chart.kind === 'ready' && <EventStatus results={events} markers={markers} />}

        <View style={styles.timeframes}>
          {TIMEFRAMES.map((option) => (
            <TimeframeTab
              key={option}
              label={option}
              selected={option === timeframe}
              onPress={() => dispatch({ type: 'setTimeframe', timeframe: option })}
            />
          ))}
        </View>
        <View style={styles.pills}>
          <Segments
            options={MODES}
            selected={mode}
            onSelect={(option) => dispatch({ type: 'setMode', mode: option })}
          />
          <Pill label="Global M2" selected={saved.chart.m2} onPress={() => dispatch({ type: 'toggleM2' })} />
          <Pill
            label={shown.length === 0 ? 'Events' : `Events · ${shown.length}`}
            selected={shown.length > 0}
            onPress={() => dispatchSheet({ type: 'open', sheet: { kind: 'events' } })}
          />
        </View>
        {overlay && <M2Caption overlay={overlay} onPress={() => dispatchSheet({ type: 'open', sheet: { kind: 'm2' } })} />}

        {catalyst && <CatalystCard catalyst={catalyst} />}
        <Stats quote={quote} trailing={asLoadable(trailing)} forward={asLoadable(forward)} />
      </ScrollView>

      {sheet.kind === 'events' && <EventsSheet categories={categories} onClose={close} />}
      {sheet.kind === 'm2' && <M2Sheet m2={globalM2} onRetry={() => void globalM2.refetch()} onClose={close} />}
      {selected !== -1 && (
        <MarkerSheet
          markers={markers}
          index={selected}
          onSelect={(id) => dispatchSheet({ type: 'stepToMarker', id })}
          onClose={close}
        />
      )}
    </>
  );
}

/** The day's chart arrives with the quote. Longer ones are separate downloads, ended at the latest trade. */
function priceFor(
  quote: Quote,
  day: PriceChart,
  timeframe: Timeframe,
  history: Loadable<PriceChart>,
  quoteStale: boolean,
): Loadable<PriceChart> {
  if (timeframe === '1D') return quoteStale ? { status: 'error', data: day } : { status: 'success', data: day };
  if (history.data === undefined) return history.status === 'error' ? { status: 'error' } : { status: 'pending' };
  const data = { ...history.data, points: endAtLastTrade(history.data.points, quote, timeframe) };
  return history.status === 'error' ? { status: 'error', data } : { status: 'success', data };
}

const M2_TEXT: Record<M2Overlay['kind'], string> = {
  loading: 'Loading money supply…',
  failed: 'Money supply didn’t load.',
  'too-short': 'M2 is monthly, so this chart is too short for it. Try 1Y or longer.',
  ready: 'M2 of the US, euro area, Japan and China, in dollars.',
};

function M2Caption({ overlay, onPress }: { overlay: M2Overlay; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.caption}>
      <AppText size={13} color="m2" style={styles.captionText}>
        {M2_TEXT[overlay.kind]}{' '}
        <AppText size={13} weight="semibold" color="m2">
          What’s covered
        </AppText>
      </AppText>
    </Pressable>
  );
}

function EventStatus({ results, markers }: { results: EventResult[]; markers: PlacedMarker[] }) {
  if (results.length === 0) return null;
  const visible = results.map(({ category }) => category).filter((category) => markers.some((marker) => marker.category === category));
  const loading = results.filter((result) => result.markers.status === 'pending' && result.markers.data === undefined);
  const failed = results.filter((result) => result.markers.status === 'error' && result.markers.data === undefined);
  const stale = results.filter((result) => result.markers.status === 'error' && result.markers.data !== undefined);
  const names = (group: EventResult[]) => group.map(({ category }) => EVENT_LABELS[category]).join(', ');
  return (
    <View>
      <EventLegend categories={visible} markers={markers} />
      {loading.length > 0 && <LaneNote text={`Loading ${names(loading)}…`} />}
      {failed.length > 0 && (
        <Pressable accessibilityRole="button" onPress={() => failed.forEach(({ retry }) => retry())}>
          <LaneNote text={`${names(failed)} didn’t load. Tap to try again.`} />
        </Pressable>
      )}
      {stale.length > 0 && (
        <Pressable accessibilityRole="button" onPress={() => stale.forEach(({ retry }) => retry())}>
          <LaneNote text={`${names(stale)} not updated. Tap to try again.`} />
        </Pressable>
      )}
      {visible.length === 0 && loading.length === 0 && failed.length === 0 && stale.length === 0 && (
        <LaneNote text="None of your events fall within this chart." />
      )}
    </View>
  );
}

const LaneNote = ({ text }: { text: string }) => (
  <AppText size={12} color="muted" style={styles.laneNote}>
    {text}
  </AppText>
);

function TimeframeTab({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.timeframe, selected && { backgroundColor: colors.fill }]}>
      <AppText size={13} weight={selected ? 'bold' : 'medium'} color={selected ? 'text' : 'muted'}>
        {label}
      </AppText>
    </Pressable>
  );
}

const range = (low: number | undefined, high: number | undefined, quote: Quote) =>
  low === undefined || high === undefined ? 'n/a' : `${formatQuote(quote.kind, low, quote)} – ${formatQuote(quote.kind, high, quote)}`;

function Stats({
  quote,
  trailing,
  forward,
}: {
  quote: Quote;
  trailing: Loadable<Parameters<typeof peSeries>[1]>;
  forward: Loadable<number | null>;
}) {
  const { kind, at, price, volume, marketCap } = quote;
  const eps = trailing.data;
  const [current] = eps ? peSeries([{ t: at, v: price }], eps) : [];
  const ratio = eps ? (current?.v ? formatRatio(current.v) : 'n/a') : trailing.status === 'error' ? 'n/a' : '…';
  const forwardRatio =
    forward.data !== undefined ? (forward.data ? formatRatio(forward.data) : 'n/a') : forward.status === 'error' ? 'n/a' : '…';
  const rows = [
    ['Day range', range(quote.dayLow, quote.dayHigh, quote)],
    ['52-week range', range(quote.yearLow, quote.yearHigh, quote)],
    ['Volume', volume ? formatCompact(volume) : 'n/a'],
    ...(marketCap && Number.isFinite(marketCap) && !isBtcQuoted(quote.symbol, quote.currency)
      ? [['Market cap', formatMarketCap(marketCap)]]
      : []),
    ...(kind === 'stock'
      ? [
          ['P/E, trailing 12 months', ratio],
          ['P/E, forward', forwardRatio],
        ]
      : []),
    ['Type', kind === 'crypto' || kind === 'index' || kind === 'currency' ? KIND_LABELS[kind] : `${KIND_LABELS[kind]} · ${quote.exchange}`],
    [quote.isOpen ? 'Last trade' : 'Market closed, last trade', formatDateTime(at)],
  ];
  return (
    <View style={styles.stats}>
      <AppText size={18} weight="bold" style={styles.statsTitle}>
        Stats
      </AppText>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.stat}>
          <AppText color="muted" size={14}>
            {label}
          </AppText>
          <AppText weight="medium" size={14}>
            {value}
          </AppText>
        </View>
      ))}
      <AppText size={12} color="muted" style={styles.sources}>
        {isBtcQuoted(quote.symbol, quote.currency) ? 'Prices from Yahoo Finance, quoted in bitcoin.' : SOURCES[kind]}
      </AppText>
    </View>
  );
}

const SOURCES = {
  stock: 'Prices from Yahoo Finance, which can lag the exchange by up to 15 minutes. Market cap is Yahoo’s figure, kept in step with live prices. The market-cap chart uses shares outstanding from SEC filings, from the day each was filed, and falls back to the current share count on intraday charts. Trailing P/E uses diluted EPS from SEC filings, from the day each was filed. Forward P/E is Yahoo’s current figure from analyst estimates. No free source publishes a continuous history of forward P/E, so the chart is trailing P/E.',
  etf: 'Prices from Yahoo Finance, which can lag the exchange by up to 15 minutes. Market cap is shares outstanding times the price, or Yahoo’s figure when it publishes one.',
  crypto: 'Prices from Yahoo Finance. Market cap is Yahoo’s figure, kept in step with live prices.',
  commodity: 'Front-month futures from Yahoo Finance, which can lag the exchange by 10 minutes or more.',
  index: 'Index levels from Yahoo Finance, which can lag the exchange by up to 15 minutes.',
  currency: 'Exchange rates from Yahoo Finance.',
};

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  name: { paddingHorizontal: GUTTER, paddingTop: 6 },
  stale: { paddingHorizontal: GUTTER, paddingVertical: 6 },
  timeframes: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 14 },
  timeframe: { flex: 1, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: GUTTER, paddingTop: 16 },
  caption: { paddingHorizontal: GUTTER, paddingTop: 12 },
  captionText: { lineHeight: 19 },
  laneNote: { paddingHorizontal: GUTTER, paddingTop: 6 },
  stats: { paddingHorizontal: GUTTER, paddingTop: 28 },
  statsTitle: { paddingBottom: 8 },
  stat: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9 },
  sources: { paddingTop: 12, lineHeight: 17 },
});
