import Ionicons from '@expo/vector-icons/Ionicons';
import { openBrowserAsync } from 'expo-web-browser';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Catalyst, NewsItem } from '../logic/catalyst';
import { formatDateTime } from '../logic/format';
import { AppText } from './text';
import { GUTTER, useColors } from './theme';

export function CatalystCard({ catalyst }: { catalyst: Catalyst }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { borderColor: colors.hairline }]}>
      <AppText size={18} weight="bold">
        Why it’s moving
      </AppText>
      <Story item={catalyst.headline} size={16} />
      {catalyst.corroboration && (
        <View style={[styles.second, { borderColor: colors.hairline }]}>
          <AppText size={12} weight="medium" color="muted">
            Also reported by
          </AppText>
          <Story item={catalyst.corroboration} size={14} />
        </View>
      )}
    </View>
  );
}

function Story({ item, size }: { item: NewsItem; size: number }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void openBrowserAsync(item.url)}
      style={({ pressed }) => [styles.story, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={styles.storyText}>
        <AppText size={size} weight="semibold" style={{ lineHeight: size * 1.35 }}>
          {item.title}
        </AppText>
        <AppText size={13} color="muted">
          {item.outlet} · {formatDateTime(item.publishedAt)}
        </AppText>
      </View>
      <Ionicons name="open-outline" size={16} color={colors.muted} style={styles.openIcon} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: GUTTER, marginTop: 24, padding: 16, borderRadius: 18, borderWidth: 1, gap: 10 },
  story: { flexDirection: 'row', gap: 10 },
  storyText: { flex: 1, gap: 6 },
  openIcon: { marginTop: 3 },
  second: { borderTopWidth: 1, paddingTop: 12, gap: 6 },
});
