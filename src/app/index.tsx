import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useReducer } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWatchRows } from '../data/queries';
import { displayName, displaySymbol } from '../logic/assets';
import { formatDateTime, formatPercent, formatPrice } from '../logic/format';
import { rowView, type RowView, type WatchRow } from '../logic/watch-row';
import { listSheetReducer } from '../state/screen-state';
import { useSaved } from '../state/store';
import { Button, IconButton, Notice } from '../ui/controls';
import { NewListForm } from '../ui/new-list-form';
import { Screen } from '../ui/screen';
import { Sheet } from '../ui/sheet';
import { Sparkline } from '../ui/sparkline';
import { AppText } from '../ui/text';
import { GUTTER, useColors } from '../ui/theme';

export default function WatchlistScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { activeList } = useSaved();
  const [sheet, dispatchSheet] = useReducer(listSheetReducer, 'none');
  const rows = useWatchRows(activeList.symbols);
  const pull = useMutation({ mutationFn: () => rows.refetch() });

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${activeList.name}. Switch list`}
          onPress={() => dispatchSheet('openLists')}
          style={styles.title}>
          <AppText size={28} weight="bold" numberOfLines={1} style={styles.titleText}>
            {activeList.name}
          </AppText>
          <Ionicons name="chevron-down" size={20} color={colors.muted} />
        </Pressable>
        <IconButton
          icon="create-outline"
          label="Edit list"
          onPress={() => router.push({ pathname: '/edit/[id]', params: { id: activeList.id } })}
        />
        <IconButton icon="search" label="Search" onPress={() => router.push('/search')} />
      </View>

      <FlatList
        data={activeList.symbols}
        keyExtractor={(symbol) => symbol}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: bottom + 24 }}
        refreshControl={
          <RefreshControl refreshing={pull.isPending} onRefresh={() => pull.mutate()} tintColor={colors.muted} />
        }
        ListHeaderComponent={
          rows.isError ? (
            <View style={styles.banner}>
              <AppText color="muted" size={14} style={styles.grow}>
                {rows.data
                  ? 'Couldn’t refresh. These are the last prices received.'
                  : 'Prices didn’t load. Check your connection.'}
              </AppText>
              <Pressable accessibilityRole="button" onPress={() => void rows.refetch()}>
                <AppText weight="semibold" size={14}>
                  Try again
                </AppText>
              </Pressable>
            </View>
          ) : rows.data ? (
            <MarketStatus rows={activeList.symbols.flatMap((symbol) => rows.data[symbol] ?? [])} />
          ) : undefined
        }
        ListEmptyComponent={
          <Notice title="Nothing here yet" detail="Search for a stock, ETF, coin or commodity to follow.">
            <Button label="Add symbols" onPress={() => router.push('/search')} />
          </Notice>
        }
        renderItem={({ item }) => <Row symbol={item} view={rowView(item, rows)} />}
      />

      {sheet === 'lists' && <ListsSheet onClose={() => dispatchSheet('close')} onNew={() => dispatchSheet('startNewList')} />}
      {sheet === 'new-list' && (
        <Sheet title="New list" onClose={() => dispatchSheet('close')}>
          <NewListForm symbols={[]} onCreated={() => dispatchSheet('close')} />
        </Sheet>
      )}
    </Screen>
  );
}

/** Says when the exchange-listed prices are from, since coins keep trading after markets close. */
function MarketStatus({ rows }: { rows: WatchRow[] }) {
  const listed = rows.filter(({ quote }) => quote.kind === 'stock' || quote.kind === 'etf');
  if (listed.length === 0) return null;
  const isOpen = listed.some(({ quote }) => quote.isOpen);
  const latest = Math.max(...listed.map(({ quote }) => quote.at));
  return (
    <AppText size={13} color="muted" style={styles.status}>
      {isOpen ? 'US markets open' : `US markets closed · prices from ${formatDateTime(latest)}`}
    </AppText>
  );
}

function Row({ symbol, view }: { symbol: string; view: RowView }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/asset/[symbol]', params: { symbol } })}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}>
      <View style={styles.grow}>
        <AppText size={16} weight="semibold">
          {displaySymbol(symbol)}
        </AppText>
        <AppText size={13} color="muted" numberOfLines={1}>
          {view.kind === 'ready' ? view.row.quote.name : displayName(symbol, view.kind === 'missing' ? 'No data from Yahoo' : ' ')}
        </AppText>
      </View>
      {view.kind === 'ready' ? <RowPrice {...view.row} /> : <AppText color="muted">—</AppText>}
    </Pressable>
  );
}

function RowPrice({ quote, points }: WatchRow) {
  const colors = useColors();
  const color = quote.change < 0 ? colors.down : colors.up;
  return (
    <>
      <Sparkline points={points} baseline={quote.price - quote.change} color={color} />
      <View style={styles.price}>
        <AppText size={16} weight="medium">
          {formatPrice(quote.price)}
        </AppText>
        <AppText size={13} weight="medium" style={{ color }}>
          {formatPercent(quote.changePct)}
        </AppText>
      </View>
    </>
  );
}

function ListsSheet({ onClose, onNew }: { onClose: () => void; onNew: () => void }) {
  const colors = useColors();
  const { saved, dispatch } = useSaved();
  return (
    <Sheet title="Your lists" onClose={onClose}>
      {saved.lists.map(({ id, name, symbols }) => (
        <Pressable
          key={id}
          accessibilityRole="button"
          accessibilityState={{ selected: id === saved.activeId }}
          onPress={() => {
            dispatch({ type: 'selectList', id });
            onClose();
          }}
          style={styles.listRow}>
          <View style={styles.grow}>
            <AppText size={16} weight="semibold">
              {name}
            </AppText>
            <AppText size={13} color="muted">
              {symbols.length === 1 ? '1 symbol' : `${symbols.length} symbols`}
            </AppText>
          </View>
          {id === saved.activeId && <Ionicons name="checkmark" size={22} color={colors.text} />}
        </Pressable>
      ))}
      <View style={styles.newList}>
        <Button label="New list" tone="quiet" onPress={onNew} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: GUTTER, paddingRight: 12, paddingVertical: 6 },
  title: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleText: { flexShrink: 1 },
  status: { paddingHorizontal: GUTTER, paddingBottom: 10 },
  banner: { flexDirection: 'row', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: GUTTER, height: 68 },
  grow: { flex: 1, gap: 2 },
  price: { minWidth: 92, alignItems: 'flex-end', gap: 2 },
  listRow: { flexDirection: 'row', alignItems: 'center', height: 60 },
  newList: { paddingTop: 12 },
});
