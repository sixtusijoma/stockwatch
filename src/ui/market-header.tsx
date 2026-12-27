import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useLiveQuote } from '../state/live';
import { headerLabel } from '../logic/assets';
import { formatPercent, formatQuote } from '../logic/format';
import { usMarketStatus, type SessionHours } from '../logic/market-hours';
import type { WatchRow } from '../logic/watch-row';
import { ExtendedChip } from './extended-line';
import { FlashingPrice } from './flashing-price';
import { Sparkline } from './sparkline';
import { AppText } from './text';
import { GUTTER, useColors } from './theme';

type Props = {
  symbols: string[];
  rows?: Record<string, WatchRow>;
  session?: SessionHours | null;
  onEdit: () => void;
};

export function MarketHeader({ symbols, rows, session, onEdit }: Props) {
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
        <AppText size={12} weight="semibold" color={open ? 'up' : 'muted'} style={styles.grow}>
          {status}
        </AppText>
        <Pressable accessibilityRole="button" accessibilityLabel="Edit markets" onPress={onEdit} hitSlop={8}>
          <AppText size={12} weight="semibold">
            Edit
          </AppText>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        accessibilityLabel="Market indexes and commodities">
        {symbols.map((symbol) => (
          <MarketCard key={symbol} symbol={symbol} row={rows?.[symbol]} onEdit={onEdit} />
        ))}
      </ScrollView>
    </View>
  );
}

function MarketCard({ symbol, row, onEdit }: { symbol: string; row?: WatchRow; onEdit: () => void }) {
  const colors = useColors();
  const quote = useLiveQuote(
    row?.quote ?? {
      symbol,
      name: headerLabel(symbol),
      kind: 'stock',
      exchange: '',
      price: 0,
      change: 0,
      changePct: 0,
      at: 0,
      isOpen: false,
    },
  );
  const name = headerLabel(symbol, row?.quote.name);
  const color = !row ? colors.muted : quote.change < 0 ? colors.down : colors.up;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={() => router.push({ pathname: '/asset/[symbol]', params: { symbol } })}
      onLongPress={onEdit}
      style={[styles.card, { backgroundColor: colors.fill }]}>
      <AppText size={12} weight="semibold" numberOfLines={1}>
        {name}
      </AppText>
      {row ? (
        <Sparkline points={row.points} baseline={quote.price - quote.change} color={color} />
      ) : (
        <View style={styles.sparkWait} />
      )}
      {row ? (
        <FlashingPrice value={quote.price} format={(value) => formatQuote(quote.kind, value, quote)} size={13} />
      ) : (
        <AppText size={13} weight="medium">
          —
        </AppText>
      )}
      <AppText size={12} weight="medium" style={{ color }}>
        {row ? formatPercent(quote.changePct) : ' '}
      </AppText>
      {row && <ExtendedChip quote={quote} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: GUTTER, paddingBottom: 8 },
  grow: { flex: 1 },
  strip: { paddingHorizontal: GUTTER, gap: 8, paddingBottom: 12 },
  card: { width: 118, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8, gap: 4 },
  sparkWait: { height: 32 },
});
