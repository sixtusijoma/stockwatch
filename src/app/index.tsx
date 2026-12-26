import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useReducer } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMarketHeader, useWatchRows } from '../data/queries';
import { rowView } from '../logic/watch-row';
import { headerEditorReducer } from '../logic/header-editor';
import { useLiveWatch } from '../state/live';
import { IDLE_ROW, listSheetReducer, rowTouchReducer } from '../state/screen-state';
import { useSaved } from '../state/store';
import { Button, IconButton, Notice } from '../ui/controls';
import { HeaderEditor } from '../ui/header-editor';
import { MarketHeader } from '../ui/market-header';
import { NewListForm } from '../ui/new-list-form';
import { Screen } from '../ui/screen';
import { Sheet } from '../ui/sheet';
import { AppText } from '../ui/text';
import { GUTTER, useColors } from '../ui/theme';
import { WatchRowItem } from '../ui/watch-row';

export default function WatchlistScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { saved, activeList, dispatch } = useSaved();
  const [sheet, dispatchSheet] = useReducer(listSheetReducer, 'none');
  const [headerEditor, dispatchHeader] = useReducer(headerEditorReducer, 'closed');
  const [touch, dispatchTouch] = useReducer(rowTouchReducer, IDLE_ROW);
  const rows = useWatchRows(activeList.symbols);
  const header = useMarketHeader(saved.header);
  useLiveWatch('watch', activeList.symbols);
  useLiveWatch('header', saved.header);
  const pull = useMutation({
    mutationFn: () => Promise.all([rows.refetch(), header.refetch()]),
  });

  const drop = () => {
    if (touch.kind === 'dragging' && touch.from !== touch.over) {
      dispatch({ type: 'moveSymbolTo', id: activeList.id, symbol: touch.symbol, to: touch.over });
    }
    dispatchTouch({ type: 'drop' });
  };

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
        scrollEnabled={touch.kind !== 'dragging'}
        extraData={touch}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: bottom + 24 }}
        refreshControl={
          <RefreshControl refreshing={pull.isPending} onRefresh={() => pull.mutate()} tintColor={colors.muted} />
        }
        ListHeaderComponent={
          <View>
            <MarketHeader
              symbols={saved.header}
              rows={header.data?.rows}
              session={header.data?.session}
              onEdit={() => dispatchHeader('open')}
            />
            {rows.isError ? (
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
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <Notice title="Nothing here yet" detail="Search for a stock, ETF, coin or commodity to follow.">
            <Button label="Add symbols" onPress={() => router.push('/search')} />
          </Notice>
        }
        renderItem={({ item, index }) => (
          <WatchRowItem
            symbol={item}
            index={index}
            view={rowView(item, rows)}
            touch={touch}
            onReveal={(symbol) => dispatchTouch({ type: 'reveal', symbol })}
            onClose={() => dispatchTouch({ type: 'close' })}
            onLift={(symbol, at) => dispatchTouch({ type: 'lift', symbol, index: at })}
            onDrag={(translationY) => dispatchTouch({ type: 'drag', y: translationY, count: activeList.symbols.length })}
            onDrop={drop}
            onRemove={(symbol) => {
              dispatch({ type: 'toggleSymbol', id: activeList.id, symbol });
              dispatchTouch({ type: 'remove', symbol });
            }}
          />
        )}
      />

      {sheet === 'lists' && <ListsSheet onClose={() => dispatchSheet('close')} onNew={() => dispatchSheet('startNewList')} />}
      {sheet === 'new-list' && (
        <Sheet title="New list" onClose={() => dispatchSheet('close')}>
          <NewListForm symbols={[]} onCreated={() => dispatchSheet('close')} />
        </Sheet>
      )}
      {headerEditor !== 'closed' && <HeaderEditor onClose={() => dispatchHeader('close')} />}
    </Screen>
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
  banner: { flexDirection: 'row', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 10 },
  grow: { flex: 1, gap: 2 },
  listRow: { flexDirection: 'row', alignItems: 'center', height: 60 },
  newList: { paddingTop: 12 },
});
