import * as Haptics from 'expo-haptics';
import { memo, useEffect, type Dispatch } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Svg, { Circle, ClipPath, Defs, G, Line, Path, Rect } from 'react-native-svg';
import { linePath, valueRange, yIn, type ChartScale } from '../logic/chart-scale';
import { formatTrillions } from '../logic/format';
import { nearestMarker, type PlacedMarker } from '../logic/markers';
import type { GapPoint, Point } from '../logic/types';
import type { Scrub, ScrubAction } from '../state/screen-state';
import { AppText } from './text';
import { markerColor, useColors, useEventColors } from './theme';

export const CHART_HEIGHT = 260;
export const PLOT_TOP = 14;
export const PLOT_BOTTOM = CHART_HEIGHT - 14;
const TAP_REACH = 18;

type Props = {
  points: GapPoint[];
  scale: ChartScale;
  baseline: number;
  rising: boolean;
  /** P/E has no good direction, so it is drawn in the text color. */
  isRatio: boolean;
  m2: Point[] | null;
  markers: PlacedMarker[];
  highlightId: string | null;
  scrub: Scrub;
  onScrub: Dispatch<ScrubAction>;
  onSelectMarker: (marker: PlacedMarker) => void;
  width: number;
};

export function PriceChart({
  points,
  scale,
  baseline,
  rising,
  isRatio,
  m2,
  markers,
  highlightId,
  scrub,
  onScrub,
  onSelectMarker,
  width,
}: Props) {
  const colors = useColors();
  const eventColors = useEventColors();
  const color = isRatio ? colors.text : rising ? colors.up : colors.down;
  const y = yIn(valueRange([...points.map((point) => point.v), baseline]), PLOT_TOP, PLOT_BOTTOM);
  const last = points.findLastIndex((point) => point.v !== null);
  const cursor = scrub.kind === 'scrubbing' ? scale.indexAt(scrub.x) : null;
  useEffect(() => {
    if (cursor !== null) void Haptics.selectionAsync();
  }, [cursor]);
  const m2Range = m2 && valueRange(m2.map((point) => point.v));
  const m2Y = m2Range && yIn(m2Range, PLOT_TOP, PLOT_BOTTOM);

  return (
    <ScrubArea scale={scale} markers={markers} onScrub={onScrub} onSelectMarker={onSelectMarker}>
      <View style={styles.chart} accessibilityLabel="Chart. Drag to inspect a point in time. Tap a line for the event.">
        <Svg width={width} height={CHART_HEIGHT}>
          <Defs>
            <ClipPath id="before-cursor">
              <Rect x={0} y={0} width={cursor === null ? width : scale.xs[cursor]} height={CHART_HEIGHT} />
            </ClipPath>
          </Defs>
          {markers.map((marker) => {
            const active = marker.id === highlightId;
            return (
              <Line
                key={marker.id}
                x1={marker.x}
                x2={marker.x}
                y1={PLOT_TOP}
                y2={PLOT_BOTTOM}
                stroke={markerColor(marker, colors, eventColors)}
                strokeOpacity={active ? 0.95 : 0.28}
                strokeWidth={active ? 1.75 : 1}
                strokeDasharray={active ? undefined : '3 5'}
              />
            );
          })}
          <Line
            x1={0}
            x2={width}
            y1={y(baseline)}
            y2={y(baseline)}
            stroke={colors.muted}
            strokeOpacity={0.45}
            strokeDasharray="1.5 5"
          />
          {m2 && m2Y && (
            <Path
              d={linePath(m2.map((point) => ({ x: scale.xAt(point.t)!, y: m2Y(point.v) })))}
              stroke={colors.m2}
              strokeWidth={1.75}
              strokeDasharray="5 4"
              fill="none"
            />
          )}
          <Series points={points} scale={scale} toY={y} color={color} faded={cursor !== null} />
          {cursor === null ? (
            <G>
              <Circle cx={scale.xs[last]} cy={y(points[last].v!)} r={8} fill={color} fillOpacity={0.18} />
              <Circle cx={scale.xs[last]} cy={y(points[last].v!)} r={3.5} fill={color} />
            </G>
          ) : (
            <G>
              <Line x1={scale.xs[cursor]} x2={scale.xs[cursor]} y1={0} y2={CHART_HEIGHT} stroke={colors.muted} />
              <Circle
                cx={scale.xs[cursor]}
                cy={y(points[cursor].v!)}
                r={5.5}
                fill={color}
                stroke={colors.background}
                strokeWidth={2}
              />
            </G>
          )}
        </Svg>
        {m2Range && (
          <View style={styles.axis}>
            <AppText size={11} weight="medium" color="m2">
              {formatTrillions(m2Range.max)}
            </AppText>
            <AppText size={11} weight="medium" color="m2">
              {formatTrillions(m2Range.min)}
            </AppText>
          </View>
        )}
      </View>
    </ScrubArea>
  );
}

type SeriesProps = { points: GapPoint[]; scale: ChartScale; toY: (v: number) => number; color: string; faded: boolean };

function Series({ points, scale, toY, color, faded }: SeriesProps) {
  const d = linePath(points.map((point, i) => ({ x: scale.xs[i], y: point.v === null ? null : toY(point.v) })));
  return <SeriesPaths d={d} color={color} faded={faded} />;
}

/** Dims the part after the cursor while scrubbing. Memoized so that scrubbing only moves the clip. */
const SeriesPaths = memo(function SeriesPaths({ d, color, faded }: { d: string; color: string; faded: boolean }) {
  return (
    <G>
      {faded && <Path d={d} stroke={color} strokeOpacity={0.3} strokeWidth={2} fill="none" strokeLinejoin="round" />}
      <Path d={d} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" clipPath="url(#before-cursor)" />
    </G>
  );
});

type ScrubAreaProps = {
  scale: ChartScale;
  markers: PlacedMarker[];
  onScrub: Dispatch<ScrubAction>;
  onSelectMarker: (marker: PlacedMarker) => void;
  children: React.ReactElement;
};

/** Scrubs on a sideways drag or a short hold, taps a nearby event line, and leaves vertical drags to the page. */
function ScrubArea({ scale, markers, onScrub, onSelectMarker, children }: ScrubAreaProps) {
  const follow = ({ x }: { x: number }) => onScrub({ type: 'drag', x, indexAt: scale.indexAt });
  const release = () => onScrub({ type: 'release' });

  // The worklets Babel plugin cannot read spread objects here, so the callbacks are written out twice.
  const drag = usePanGesture({
    disableReanimated: true,
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: follow,
    onUpdate: follow,
    onDeactivate: release,
  });
  const hold = usePanGesture({
    disableReanimated: true,
    activateAfterLongPress: 180,
    onActivate: follow,
    onUpdate: follow,
    onDeactivate: release,
  });
  const tap = useTapGesture({
    disableReanimated: true,
    onActivate: ({ x }) => {
      const marker = nearestMarker(markers, x, TAP_REACH);
      if (marker) onSelectMarker(marker);
    },
  });
  return (
    <GestureDetector gesture={useCompetingGestures(drag, hold, tap)} touchAction="pan-y">
      {children}
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  chart: { height: CHART_HEIGHT },
  axis: {
    position: 'absolute',
    right: 6,
    top: 0,
    bottom: 0,
    paddingVertical: 2,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    pointerEvents: 'none',
  },
});
