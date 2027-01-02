import { StyleSheet, View } from 'react-native';
import { fedMove, type FedMove } from '../logic/macro';
import type { EventCategory, PlacedMarker } from '../logic/markers';
import { EVENT_LABELS } from './event-text';
import { AppText } from './text';
import { GUTTER, useColors, useEventColors } from './theme';

const FED_LEGEND: { move: FedMove; label: string }[] = [
  { move: 'hike', label: 'Fed hike' },
  { move: 'cut', label: 'Fed cut' },
  { move: 'hold', label: 'Fed hold' },
];

export function EventLegend({ categories, markers }: { categories: EventCategory[]; markers: PlacedMarker[] }) {
  const colors = useColors();
  const eventColors = useEventColors();
  const fedMoves = new Set(markers.flatMap((marker) => (marker.event.type === 'fomc' ? [fedMove(marker.event.decision)] : [])));
  const items: { key: string; label: string; color: string }[] = [];
  for (const category of categories) {
    if (category !== 'fomc') {
      items.push({ key: category, label: EVENT_LABELS[category], color: eventColors[category] });
      continue;
    }
    for (const { move, label } of FED_LEGEND) {
      if (!fedMoves.has(move)) continue;
      items.push({
        key: move,
        label,
        color: move === 'hike' ? colors.down : move === 'cut' ? colors.up : eventColors.fomc,
      });
    }
  }
  return (
    <View style={styles.legend}>
      {items.map((item) => (
        <View key={item.key} style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: item.color }]} />
          <AppText size={12} color="muted">
            {item.label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, paddingHorizontal: GUTTER, paddingTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
