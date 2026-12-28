import { StyleSheet, View } from 'react-native';
import { EXTENDED_LABELS, EXTENDED_SHORT, extendedHoursOf } from '../logic/extended-hours';
import { formatChange, formatPercent, formatQuote } from '../logic/format';
import type { Quote } from '../logic/types';
import { FlashingPrice } from './flashing-price';
import { AppText } from './text';
import { useColors } from './theme';

export function ExtendedLine({ quote }: { quote: Quote }) {
  const hours = extendedHoursOf(quote);
  const colors = useColors();
  if (!hours) return null;
  const color = hours.change < 0 ? colors.down : colors.up;
  return (
    <View style={styles.line} accessibilityLabel={`${EXTENDED_LABELS[hours.session]} ${formatQuote(quote.kind, hours.price, quote)}`}>
      <AppText size={13} color="muted">
        {EXTENDED_LABELS[hours.session]}
      </AppText>
      <FlashingPrice value={hours.price} format={(value) => formatQuote(quote.kind, value, quote)} size={13} />
      <AppText size={13} weight="medium" style={{ color }}>
        {formatChange(hours.change, hours.price, quote)} ({formatPercent(hours.changePct)})
      </AppText>
    </View>
  );
}

export function ExtendedChip({ quote }: { quote: Quote }) {
  const hours = extendedHoursOf(quote, { activeOnly: true });
  if (!hours) return null;
  const changePct = ((hours.price - quote.price) / quote.price) * 100;
  const tone = changePct > 0 ? 'up' : changePct < 0 ? 'down' : 'muted';
  return (
    <AppText size={11} color={tone} numberOfLines={1}>
      {EXTENDED_SHORT[hours.session]} {formatPercent(changePct)}
    </AppText>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingBottom: 8 },
});
