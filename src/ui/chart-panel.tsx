import { useEffect, useReducer } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ChartView } from '../logic/chart-view';
import type { ChartScale } from '../logic/chart-scale';
import {
  formatChange,
  formatMarketCap,
  formatMarketCapChange,
  formatPercent,
  formatQuote,
  formatRatio,
  formatTrillions,
} from '../logic/format';
import { m2At } from '../logic/m2';
import { nearestMarker, type PlacedMarker } from '../logic/markers';
import { periodLabel, pointLabel } from '../logic/period';
import type { Point, Quote, Timeframe } from '../logic/types';
import { eventCaptionReducer, NO_CAPTION, NOT_SCRUBBING, scrubReducer, type Scrub } from '../state/screen-state';
import { Button, Loading, Notice } from './controls';
import { EventLines } from './event-lines';
import { describeEvent } from './event-text';
import { ExtendedLine } from './extended-line';
import { FlashingPrice } from './flashing-price';
import { CHART_HEIGHT, PriceChart } from './price-chart';
import { AppText } from './text';
import { GUTTER, markerColor, useColors, useEventColors } from './theme';

type ReadyChart = Extract<ChartView, { kind: 'ready' }> & { scale: ChartScale };

type Props = {
  quote: Quote;
  timeframe: Timeframe;
  view: Exclude<ChartView, { kind: 'ready' }> | ReadyChart;
  m2: Point[] | null;
  markers: PlacedMarker[];
  reserveCaption: boolean;
  selectedId: string | null;
  width: number;
  onRetry: (download: 'price' | 'earnings' | 'shares') => void;
  onSelectMarker: (marker: PlacedMarker) => void;
};

const SCRUB_EVENT_REACH = 14;

/** The headline number and the chart under it. Dragging the chart drives the headline. */
export function ChartPanel({
  quote,
  timeframe,
  view,
  m2,
  markers,
  reserveCaption,
  selectedId,
  width,
  onRetry,
  onSelectMarker,
}: Props) {
  if (view.kind !== 'ready') {
    return (
      <View>
        <Headline
          value={formatQuote(quote.kind, quote.price, quote)}
          live={quote.price}
          format={(next) => formatQuote(quote.kind, next, quote)}
          caption=" "
        />
        <ExtendedLine quote={quote} />
        {reserveCaption && <View style={styles.scrubEvent} />}
        <View style={styles.placeholder}>
          {view.kind === 'loading' && <Loading />}
          {view.kind === 'unavailable' && <Notice title={view.title} detail={view.reason} />}
          {view.kind === 'failed' && (
            <Notice title="This chart didn’t load" detail="Check your connection.">
              <Button label="Try again" onPress={() => onRetry(view.download)} />
            </Notice>
          )}
        </View>
      </View>
    );
  }

  return (
    <ReadyPanel
      view={view}
      quote={quote}
      timeframe={timeframe}
      m2={m2}
      markers={markers}
      reserveCaption={reserveCaption}
      selectedId={selectedId}
      width={width}
      onRetry={onRetry}
      onSelectMarker={onSelectMarker}
    />
  );
}

type ReadyProps = Omit<Props, 'view'> & { view: ReadyChart };

/** Holds the drag, so it ends with the chart: one that fails and comes back starts idle. */
function ReadyPanel({
  quote,
  timeframe,
  view,
  m2,
  markers,
  reserveCaption,
  selectedId,
  width,
  onRetry,
  onSelectMarker,
}: ReadyProps) {
  const [scrub, dispatchScrub] = useReducer(scrubReducer, NOT_SCRUBBING);
  const [caption, dispatchCaption] = useReducer(eventCaptionReducer, NO_CAPTION);
  const scrubMarker =
    scrub.kind === 'scrubbing' ? nearestMarker(markers, scrub.x, SCRUB_EVENT_REACH) : undefined;
  const highlightId = selectedId ?? scrubMarker?.id ?? null;
  const captionMarker = caption.kind === 'event' ? markers.find((marker) => marker.id === caption.id) : undefined;

  useEffect(() => {
    dispatchCaption({ type: 'markers', count: reserveCaption ? Math.max(markers.length, 1) : 0 });
  }, [markers.length, reserveCaption]);

  return (
    <View>
      <ScrubbedHeadline view={view} quote={quote} timeframe={timeframe} m2={m2} scrub={scrub} />
      {(reserveCaption || caption.kind !== 'none') && (
        <ScrubEvent marker={scrub.kind === 'scrubbing' ? captionMarker : undefined} />
      )}
      <PriceChart
        points={view.points}
        scale={view.scale}
        baseline={view.baseline}
        rising={lastValue(view) >= view.baseline}
        isRatio={view.mode === 'pe'}
        m2={m2}
        markers={markers}
        highlightId={highlightId}
        scrub={scrub}
        onScrub={(action) => {
          dispatchScrub(action);
          if (action.type === 'release') dispatchCaption({ type: 'release' });
          else dispatchCaption({ type: 'scrub', markerId: nearestMarker(markers, action.x, SCRUB_EVENT_REACH)?.id ?? null });
        }}
        onSelectMarker={onSelectMarker}
        width={width}
      />
      {view.stale && view.retry && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Not updated. Tap to retry."
          onPress={() => onRetry(view.retry!)}
          style={styles.stale}>
          <AppText size={12} color="muted">
            Not updated. Tap to retry.
          </AppText>
        </Pressable>
      )}
    </View>
  );
}

const lastValue = ({ points }: ReadyChart) => points.findLast((point) => point.v !== null)!.v!;

type HeadlineProps = { view: ReadyChart; quote: Quote; timeframe: Timeframe; m2: Point[] | null; scrub: Scrub };

function ScrubbedHeadline({ view, quote, timeframe, m2, scrub }: HeadlineProps) {
  const { points, baseline, mode, scale } = view;
  const isScrubbing = scrub.kind === 'scrubbing';
  const point = isScrubbing ? points[scale.indexAt(scrub.x)] : points.findLast(({ v }) => v !== null)!;
  // P/E stops where trailing earnings turn negative, so its last value may be an old one.
  const liveCap = mode === 'cap' && !isScrubbing ? (quote.marketCap ?? point.v!) : undefined;
  const value = isScrubbing ? point.v! : mode === 'price' ? quote.price : (liveCap ?? point.v!);
  const change = value - baseline;
  const percent = formatPercent((value / baseline - 1) * 100);
  const isCurrent = point === points[points.length - 1];
  const when =
    isScrubbing || !isCurrent ? pointLabel(timeframe, point.t) : periodLabel(timeframe, quote);
  const m2Value = isScrubbing && m2 ? m2At(m2, point.t) : null;
  const suffix = m2Value === null ? when : `${when} · M2 ${formatTrillions(m2Value)}`;

  if (mode === 'price') {
    return (
      <>
        <Headline
          value={formatQuote(quote.kind, value, quote)}
          live={isScrubbing ? undefined : quote.price}
          format={(next) => formatQuote(quote.kind, next, quote)}
          delta={{ text: `${formatChange(change, value, quote)} (${percent})`, isUp: change >= 0 }}
          caption={suffix}
        />
        {!isScrubbing && <ExtendedLine quote={quote} />}
      </>
    );
  }
  if (mode === 'cap') {
    return (
      <Headline
        value={formatMarketCap(value)}
        live={liveCap}
        format={formatMarketCap}
        delta={{ text: `${formatMarketCapChange(change)} (${percent})`, isUp: change >= 0 }}
        caption={`Market cap · ${suffix}`}
      />
    );
  }
  return <Headline value={formatRatio(value)} delta={{ text: percent }} caption={`Trailing P/E · ${suffix}`} />;
}

function ScrubEvent({ marker }: { marker?: PlacedMarker }) {
  const colors = useColors();
  const eventColors = useEventColors();
  const details = marker ? describeEvent(marker.event) : null;
  return (
    <View style={styles.scrubEvent} accessibilityLabel={details ? details.caption : 'Event details'}>
      {marker && details && (
        <>
          <View style={[styles.eventDot, { backgroundColor: markerColor(marker, colors, eventColors) }]} />
          <View style={styles.eventCaption}>
            <EventLines lines={details.captionLines ?? [[{ text: details.caption }]]} />
          </View>
        </>
      )}
    </View>
  );
}

type HeadlineText = {
  value: string;
  live?: number;
  format?: (value: number) => string;
  delta?: { text: string; isUp?: boolean };
  caption: string;
};

function Headline({ value, live, format, delta, caption }: HeadlineText) {
  const colors = useColors();
  const color = delta?.isUp === undefined ? colors.text : delta.isUp ? colors.up : colors.down;
  return (
    <View style={styles.headline}>
      {live !== undefined && format ? (
        <FlashingPrice value={live} format={format} size={42} weight="bold" />
      ) : (
        <AppText size={42} weight="bold" accessibilityRole="header">
          {value}
        </AppText>
      )}
      <AppText size={14} color="muted" numberOfLines={1}>
        {delta && (
          <AppText size={14} weight="semibold" style={{ color }}>
            {delta.text}
            {'  '}
          </AppText>
        )}
        {caption}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  headline: { paddingHorizontal: GUTTER, paddingBottom: 14, gap: 2 },
  placeholder: { height: CHART_HEIGHT },
  stale: { paddingHorizontal: GUTTER, paddingTop: 6 },
  scrubEvent: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: GUTTER, minHeight: 40, paddingTop: 2 },
  eventDot: { width: 7, height: 7, borderRadius: 4, marginTop: 5 },
  eventCaption: { flex: 1 },
});
