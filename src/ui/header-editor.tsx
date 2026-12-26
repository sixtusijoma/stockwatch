import { router } from 'expo-router';
import { useReducer } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { MARKET_HEADER, headerLabel } from '../logic/assets';
import { headerEditorReducer } from '../logic/header-editor';
import { IDLE_ROW, rowTouchReducer, type RowTouch } from '../state/screen-state';
import { useSaved } from '../state/store';
import { Button, IconButton } from './controls';
import { Sheet } from './sheet';
import { AppText } from './text';
import { useColors } from './theme';

const HEADER_ROW = 52;

export function HeaderEditor({ onClose }: { onClose: () => void }) {
  const colors = useColors();
  const { saved, dispatch } = useSaved();
  const [mode, dispatchMode] = useReducer(headerEditorReducer, 'editing');
  const [touch, dispatchTouch] = useReducer(rowTouchReducer, IDLE_ROW);
  const unused = MARKET_HEADER.filter(({ symbol }) => !saved.header.includes(symbol));

  const drop = (symbol: string) => {
    if (touch.kind === 'dragging' && touch.from !== touch.over) {
      dispatch({ type: 'moveHeaderTo', symbol, to: touch.over });
    }
    dispatchTouch({ type: 'drop' });
  };

  return (
    <Sheet title={mode === 'adding' ? 'Add to header' : 'Edit markets'} onClose={onClose}>
      {mode === 'adding' ? (
        <>
          {unused.map(({ symbol, name }) => (
            <Pressable
              key={symbol}
              accessibilityRole="button"
              accessibilityLabel={`Add ${name}`}
              onPress={() => dispatch({ type: 'toggleHeader', symbol })}
              style={styles.row}>
              <AppText size={16} weight="semibold" style={styles.grow}>
                {name}
              </AppText>
              <AppText color="muted">Add</AppText>
            </Pressable>
          ))}
          <Button
            label="Find a symbol"
            tone="quiet"
            onPress={() => {
              onClose();
              router.push({ pathname: '/search', params: { target: 'header' } });
            }}
          />
          <View style={styles.gap}>
            <Button label="Done" onPress={() => dispatchMode('doneAdding')} />
          </View>
        </>
      ) : (
        <>
          {saved.header.map((symbol, index) => (
            <HeaderEditRow
              key={symbol}
              symbol={symbol}
              index={index}
              touch={touch}
              onLift={(at) => dispatchTouch({ type: 'lift', symbol, index: at })}
              onDrag={(y) => dispatchTouch({ type: 'drag', y, count: saved.header.length, height: HEADER_ROW })}
              onDrop={() => drop(symbol)}
              onRemove={() => dispatch({ type: 'toggleHeader', symbol })}
              color={colors.down}
            />
          ))}
          <View style={styles.gap}>
            <Button label="Add" onPress={() => dispatchMode('add')} />
          </View>
        </>
      )}
    </Sheet>
  );
}

function HeaderEditRow({
  symbol,
  index,
  touch,
  onLift,
  onDrag,
  onDrop,
  onRemove,
  color,
}: {
  symbol: string;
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
          ? -HEADER_ROW
          : HEADER_ROW
        : 0
      : 0;
  const drag = usePanGesture({
    disableReanimated: true,
    onActivate: () => onLift(index),
    onUpdate: ({ translationY }) => onDrag(translationY),
    onDeactivate: onDrop,
  });
  return (
    <View style={[styles.row, { transform: [{ translateY: dragging && touch.kind === 'dragging' ? touch.y : shift }] }]}>
      <IconButton icon="remove-circle" color={color} label={`Remove ${headerLabel(symbol)}`} onPress={onRemove} />
      <AppText size={16} weight="semibold" style={styles.grow}>
        {headerLabel(symbol)}
      </AppText>
      <GestureDetector gesture={drag} touchAction="none">
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={`Reorder ${headerLabel(symbol)}`}
          style={styles.handle}>
          <AppText size={18} color="muted">
            ≡
          </AppText>
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: HEADER_ROW },
  grow: { flex: 1 },
  gap: { paddingTop: 12 },
  handle: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
