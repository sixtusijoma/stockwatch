import { useLocalSearchParams } from 'expo-router';
import { useReducer, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWatchRows } from '../../data/queries';
import { displaySymbol } from '../../logic/assets';
import type { Watchlist } from '../../state/app-state';
import { deleteReducer } from '../../state/screen-state';
import { useSaved } from '../../state/store';
import { Button, IconButton, Notice } from '../../ui/controls';
import { leave } from '../../ui/leave';
import { Screen } from '../../ui/screen';
import { AppText } from '../../ui/text';
import { FONTS, GUTTER, useColors } from '../../ui/theme';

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

  const saveName = () => {
    const trimmed = name.trim();
    if (trimmed) dispatch({ type: 'renameList', id: list.id, name: trimmed });
    else setName(list.name);
  };

  return (
    <Screen modal>
      <View style={styles.header}>
        <AppText size={20} weight="bold" style={styles.grow}>
          Edit list
        </AppText>
        <IconButton icon="close" label="Close" onPress={leave} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bottom + 24 }}>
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
        {list.symbols.map((symbol, i) => (
          <View key={symbol} style={styles.row}>
            <IconButton
              icon="remove-circle"
              color={colors.down}
              label={`Remove ${displaySymbol(symbol)}`}
              onPress={() => dispatch({ type: 'toggleSymbol', id: list.id, symbol })}
            />
            <View style={styles.grow}>
              <AppText size={16} weight="semibold">
                {displaySymbol(symbol)}
              </AppText>
              <AppText size={13} color="muted" numberOfLines={1}>
                {rows?.[symbol]?.quote.name ?? ' '}
              </AppText>
            </View>
            <IconButton
              icon="arrow-up"
              label={`Move ${displaySymbol(symbol)} up`}
              disabled={i === 0}
              onPress={() => dispatch({ type: 'moveSymbol', id: list.id, symbol, by: -1 })}
            />
            <IconButton
              icon="arrow-down"
              label={`Move ${displaySymbol(symbol)} down`}
              disabled={i === list.symbols.length - 1}
              onPress={() => dispatch({ type: 'moveSymbol', id: list.id, symbol, by: 1 })}
            />
          </View>
        ))}
        {!isOnlyList && <DeleteList list={list} />}
      </ScrollView>
    </Screen>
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
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 60 },
  actions: { gap: 10, paddingHorizontal: GUTTER, paddingTop: 24 },
  question: { textAlign: 'center' },
});
