import { StyleSheet, View } from 'react-native';
import type { EventCategory } from '../logic/markers';
import { EVENT_LABELS } from './event-text';
import { AppText } from './text';
import { GUTTER, useEventColors } from './theme';

export function EventLegend({ categories }: { categories: EventCategory[] }) {
  const eventColors = useEventColors();
  return (
    <View style={styles.legend}>
      {categories.map((category) => (
        <View key={category} style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: eventColors[category] }]} />
          <AppText size={12} color="muted">
            {EVENT_LABELS[category]}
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
