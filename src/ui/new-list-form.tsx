import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useSaved } from '../state/store';
import { Button } from './controls';
import { SHEET_OPEN_MS } from './sheet';
import { FONTS, useColors } from './theme';

/** Browsers ignore focus on a sheet that is still sliding in, so this waits for it to arrive. */
function focusWhenOpen(input: { focus: () => void } | null) {
  const timer = setTimeout(() => input?.focus(), SHEET_OPEN_MS);
  return () => clearTimeout(timer);
}

type Props = { symbols: string[]; onCreated: () => void };

/** Creates a list holding `symbols` and makes it the active one. */
export function NewListForm({ symbols, onCreated }: Props) {
  const colors = useColors();
  const { dispatch } = useSaved();
  const [name, setName] = useState('');
  const trimmed = name.trim();

  const create = () => {
    if (!trimmed) return;
    dispatch({ type: 'createList', id: `list-${Date.now()}`, name: trimmed, symbols });
    onCreated();
  };

  return (
    <View style={styles.form}>
      <TextInput
        ref={focusWhenOpen}
        accessibilityLabel="List name"
        placeholder="List name"
        placeholderTextColor={colors.muted}
        maxLength={30}
        returnKeyType="done"
        value={name}
        onChangeText={setName}
        onSubmitEditing={create}
        style={[styles.input, { color: colors.text, backgroundColor: colors.fill }]}
      />
      <Button label="Create list" onPress={create} disabled={!trimmed} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14, paddingTop: 8 },
  input: { height: 50, borderRadius: 14, paddingHorizontal: 16, fontSize: 17, fontFamily: FONTS.medium, outlineStyle: 'solid', outlineWidth: 0 },
});
