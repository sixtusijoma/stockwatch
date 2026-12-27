import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { displayName, displaySymbol } from '../logic/assets';
import { formatPercent, formatQuote } from '../logic/format';
import type { RowView, WatchRow } from '../logic/watch-row';
import { useLiveQuote } from '../state/live';
import { REMOVE_WIDTH, ROW_HEIGHT, type RowTouch } from '../state/screen-state';
import { ExtendedChip } from './extended-line';
import { FlashingPrice } from './flashing-price';
import { Sparkline } from './sparkline';
import { AppText } from './text';
import { GUTTER, useColors } from './theme';

type Props = {
  symbol: string;
  index: number;
  view: RowView;
  touch: RowTouch;
  onReveal: (symbol: string) => void;
  onClose: () => void;
  onLift: (symbol: string, index: number) => void;
  onDrag: (translationY: number) => void;
  onDrop: () => void;
  onRemove: (symbol: string) => void;
};

export function WatchRowItem({
  symbol,
  index,
  view,
  touch,
  onReveal,
  onClose,
  onLift,
  onDrag,
  onDrop,
  onRemove,
}: Props) {
  const colors = useColors();
  const [swipeX, setSwipeX] = useState(0);
  const revealed = touch.kind === 'revealed' && touch.symbol === symbol;
  const dragging = touch.kind === 'dragging' && touch.symbol === symbol;
  const shift =
    touch.kind === 'dragging' && touch.symbol !== symbol
      ? index >= Math.min(touch.from, touch.over) && index <= Math.max(touch.from, touch.over)
        ? touch.from < touch.over
          ? -ROW_HEIGHT
          : ROW_HEIGHT
        : 0
      : 0;
  const slide = dragging ? 0 : swipeX !== 0 ? Math.max(-REMOVE_WIDTH, Math.min(0, swipeX)) : revealed ? -REMOVE_WIDTH : 0;

  const open = () => {
    if (revealed) onClose();
    else if (touch.kind !== 'dragging') router.push({ pathname: '/asset/[symbol]', params: { symbol } });
  };

  const swipe = usePanGesture({
    disableReanimated: true,
    activeOffsetX: [-16, 16],
    failOffsetY: [-12, 12],
    onUpdate: ({ translationX }) => setSwipeX((revealed ? -REMOVE_WIDTH : 0) + translationX),
    onDeactivate: ({ translationX }) => {
      const x = (revealed ? -REMOVE_WIDTH : 0) + translationX;
      setSwipeX(0);
      if (x < -REMOVE_WIDTH / 2) onReveal(symbol);
      else onClose();
    },
  });
  const hold = usePanGesture({
    disableReanimated: true,
    activateAfterLongPress: 350,
    onActivate: () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onLift(symbol, index);
    },
    onUpdate: ({ translationY }) => onDrag(translationY),
    onDeactivate: onDrop,
  });
  const tap = useTapGesture({ disableReanimated: true, onActivate: open });
  const name = view.kind === 'ready' ? view.row.quote.name : displayName(symbol, view.kind === 'missing' ? 'No data from Yahoo' : '');

  return (
    <View
      style={[
        styles.slot,
        { transform: [{ translateY: dragging && touch.kind === 'dragging' ? touch.y : shift }], zIndex: dragging ? 2 : 0 },
      ]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove ${displaySymbol(symbol)} from list`}
        onPress={() => onRemove(symbol)}
        style={styles.remove}>
        <View style={[styles.removeCircle, { backgroundColor: colors.down }]}>
          <Ionicons name="trash" size={20} color="#FFFFFF" />
        </View>
        <AppText size={11} weight="semibold" style={{ color: colors.down }}>
          Remove
        </AppText>
      </Pressable>
      <GestureDetector gesture={useCompetingGestures(swipe, hold, tap)} touchAction="pan-y">
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${displaySymbol(symbol)} ${name}`.trim()}
          style={[
            styles.row,
            { backgroundColor: dragging ? colors.fill : colors.background, transform: [{ translateX: slide }] },
          ]}>
          <View style={styles.grow}>
            <AppText size={16} weight="semibold">
              {displaySymbol(symbol)}
            </AppText>
            <AppText size={13} color="muted" numberOfLines={1}>
              {name || ' '}
            </AppText>
          </View>
          {view.kind === 'ready' ? <RowPrice {...view.row} /> : <AppText color="muted">—</AppText>}
        </View>
      </GestureDetector>
    </View>
  );
}

function RowPrice({ quote: raw, points }: WatchRow) {
  const quote = useLiveQuote(raw);
  const colors = useColors();
  const color = quote.change < 0 ? colors.down : colors.up;
  return (
    <>
      <Sparkline points={points} baseline={quote.price - quote.change} color={color} />
      <View style={styles.price}>
        <FlashingPrice value={quote.price} format={(value) => formatQuote(quote.kind, value, quote)} size={16} />
        <AppText size={13} weight="medium" style={{ color }}>
          {formatPercent(quote.changePct)}
        </AppText>
        <ExtendedChip quote={quote} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  slot: { height: ROW_HEIGHT, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: GUTTER, height: ROW_HEIGHT },
  grow: { flex: 1, gap: 2 },
  price: { minWidth: 92, alignItems: 'flex-end', gap: 2 },
  remove: {
    position: 'absolute',
    right: 12,
    width: 56,
    alignItems: 'center',
    gap: 2,
  },
  removeCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
