import { useLocalSearchParams } from 'expo-router';
import { useReducer, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWatchRows } from '../../data/queries';
import { displaySymbol } from '../../logic/assets';
import type { Watchlist } from '../../state/app-state';
import { deleteReducer, IDLE_ROW, rowTouchReducer, type RowTouch } from '../../state/screen-state';
import { useSaved } from '../../state/store';
import { Button, IconButton, Notice } from '../../ui/controls';
import { leave } from '../../ui/leave';
import { Screen } from '../../ui/screen';
import { AppText } from '../../ui/text';
import { FONTS, GUTTER, useColors } from '../../ui/theme';

const EDIT_ROW = 60;

export default function EditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { saved } = useSaved();
  const list = saved.lists.find((entry) => entry.id === id);
  if (list) return <Editor list={list} isOnlyList={saved.lists.length === 1} />;
  return (
    <Screen modal>
      <Notice title="This list was deleted">
        <Button label="Close" onPress={leave} />
      </Notice>
    </Screen>
  );
}

function Editor({ list, isOnlyList }: { list: Watchlist; isOnlyList: boolean }) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { dispatch } = useSaved();
  const { data: rows } = useWatchRows(list.symbols);
  const [name, setName] = useState(list.name);
  const [touch, dispatchTouch] = useReducer(rowTouchReducer, IDLE_ROW);

  const saveName = () => {
    const trimmed = name.trim();
    if (trimmed) dispatch({ type: 'renameList', id: list.id, name: trimmed });
    else setName(list.name);
  };

  const drop = (symbol: string) => {
    if (touch.kind === 'dragging' && touch.from !== touch.over) {
      dispatch({ type: 'moveSymbolTo', id: list.id, symbol, to: touch.over });
    }
    dispatchTouch({ type: 'drop' });
  };

  return (
    <Screen modal>
      <View style={styles.header}>
        <AppText size={20} weight="bold" style={styles.grow}>
          Edit list
        </AppText>
        <IconButton icon="close" label="Close" onPress={leave} />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        scrollEnabled={touch.kind !== 'dragging'}
        contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <TextInput
          accessibilityLabel="List name"
          maxLength={30}
          returnKeyType="done"
          value={name}
          onChangeText={setName}
          onBlur={saveName}
          style={[styles.input, { color: colors.text, backgroundColor: colors.fill }]}
        />
        {list.symbols.length === 0 && <Notice title="This list is empty" detail="Add symbols from search." />}
        {list.symbols.map((symbol, index) => (
          <EditRow
            key={symbol}
            symbol={symbol}
            name={rows?.[symbol]?.quote.name ?? ' '}
            index={index}
            touch={touch}
            onLift={(at) => dispatchTouch({ type: 'lift', symbol, index: at })}
            onDrag={(y) => dispatchTouch({ type: 'drag', y, count: list.symbols.length, height: EDIT_ROW })}
            onDrop={() => drop(symbol)}
            onRemove={() => dispatch({ type: 'toggleSymbol', id: list.id, symbol })}
            color={colors.down}
          />
        ))}
        {!isOnlyList && <DeleteList list={list} />}
      </ScrollView>
    </Screen>
  );
}

function EditRow({
  symbol,
  name,
  index,
  touch,
  onLift,
  onDrag,
  onDrop,
  onRemove,
  color,
}: {
  symbol: string;
  name: string;
  index: number;
  touch: RowTouch;
  onLift: (index: number) => void;
  onDrag: (y: number) => void;
  onDrop: () => void;
  onRemove: () => void;
  color: string;
}) {
  const dragging = touch.kind === 'dragging' && touch.symbol === symbol;
  const shift =
    touch.kind === 'dragging' && touch.symbol !== symbol
      ? index >= Math.min(touch.from, touch.over) && index <= Math.max(touch.from, touch.over)
        ? touch.from < touch.over
          ? -EDIT_ROW
          : EDIT_ROW
        : 0
      : 0;
  const drag = usePanGesture({
    disableReanimated: true,
    onActivate: () => onLift(index),
    onUpdate: ({ translationY }) => onDrag(translationY),
    onDeactivate: onDrop,
  });
  return (
    <View style={[styles.row, { transform: [{ translateY: dragging && touch.kind === 'dragging' ? touch.y : shift }], zIndex: dragging ? 2 : 0 }]}>
      <IconButton icon="remove-circle" color={color} label={`Remove ${displaySymbol(symbol)}`} onPress={onRemove} />
      <View style={styles.grow}>
        <AppText size={16} weight="semibold">
          {displaySymbol(symbol)}
        </AppText>
        <AppText size={13} color="muted" numberOfLines={1}>
          {name}
        </AppText>
      </View>
      <GestureDetector gesture={drag} touchAction="none">
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={`Reorder ${displaySymbol(symbol)}`}
          style={styles.handle}>
          <AppText size={18} color="muted">
            ≡
          </AppText>
        </View>
      </GestureDetector>
    </View>
  );
}

function DeleteList({ list }: { list: Watchlist }) {
  const { dispatch } = useSaved();
  const [step, dispatchStep] = useReducer(deleteReducer, 'idle');

  if (step === 'idle') {
    return (
      <View style={styles.actions}>
        <Button label="Delete list" tone="quiet" onPress={() => dispatchStep('ask')} />
      </View>
    );
  }
  return (
    <View style={styles.actions}>
      <AppText style={styles.question}>Delete “{list.name}”? This can’t be undone.</AppText>
      <Button
        label="Delete"
        tone="danger"
        onPress={() => {
          dispatch({ type: 'deleteList', id: list.id });
          leave();
        }}
      />
      <Button label="Keep it" tone="quiet" onPress={() => dispatchStep('keep')} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: GUTTER, paddingRight: 12 },
  grow: { flex: 1, gap: 2 },
  input: {
    height: 50,
    borderRadius: 14,
    marginHorizontal: GUTTER,
    marginVertical: 10,
    paddingHorizontal: 16,
    fontSize: 17,
    fontFamily: FONTS.medium,
    outlineStyle: 'solid',
    outlineWidth: 0,
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: EDIT_ROW },
  handle: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  actions: { gap: 10, paddingHorizontal: GUTTER, paddingTop: 24 },
  question: { textAlign: 'center' },
});
