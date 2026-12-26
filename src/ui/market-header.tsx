import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MARKET_HEADER } from '../logic/assets';
import { formatPercent, formatQuote } from '../logic/format';
import { usMarketStatus, type SessionHours } from '../logic/market-hours';
import type { WatchRow } from '../logic/watch-row';
import { Sparkline } from './sparkline';
import { AppText } from './text';
import { GUTTER, useColors } from './theme';

type Props = {
  rows?: Record<string, WatchRow>;
  session?: SessionHours | null;
};

export function MarketHeader({ rows, session }: Props) {
  const colors = useColors();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const status = usMarketStatus(now, session);
  const open = status === 'U.S. MARKETS OPEN';
  return (
    <View>
      <View style={styles.status} accessibilityLabel="Market status">
        <Ionicons name="ellipse" size={8} color={open ? colors.up : colors.muted} />
        <AppText size={12} weight="semibold" color={open ? 'up' : 'muted'}>
          {status}
        </AppText>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        accessibilityLabel="Market indexes and commodities">
        {MARKET_HEADER.map(({ symbol, name }) => (
          <MarketCard key={symbol} symbol={symbol} name={name} row={rows?.[symbol]} />
        ))}
      </ScrollView>
    </View>
  );
}

function MarketCard({ symbol, name, row }: { symbol: string; name: string; row?: WatchRow }) {
  const colors = useColors();
  const color = !row ? colors.muted : row.quote.change < 0 ? colors.down : colors.up;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={() => router.push({ pathname: '/asset/[symbol]', params: { symbol } })}
      style={[styles.card, { backgroundColor: colors.fill }]}>
      <AppText size={12} weight="semibold" numberOfLines={1}>
        {name}
      </AppText>
      {row ? (
        <Sparkline points={row.points} baseline={row.quote.price - row.quote.change} color={color} />
      ) : (
        <View style={styles.sparkWait} />
      )}
      <AppText size={13} weight="medium">
        {row ? formatQuote(row.quote.kind, row.quote.price) : '—'}
      </AppText>
      <AppText size={12} weight="medium" style={{ color }}>
        {row ? formatPercent(row.quote.changePct) : ' '}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: GUTTER, paddingBottom: 8 },
  strip: { paddingHorizontal: GUTTER, gap: 8, paddingBottom: 12 },
  card: { width: 118, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8, gap: 4 },
  sparkWait: { height: 32 },
});
