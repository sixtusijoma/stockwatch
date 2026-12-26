import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from './theme';

type Props = { children: ReactNode; modal?: boolean };

/** A full screen below the status bar. iOS already insets modal cards, so those skip the padding. */
export function Screen({ children, modal = false }: Props) {
  const colors = useColors();
  const { top } = useSafeAreaInsets();
  const paddingTop = modal && Platform.OS === 'ios' ? 12 : top + 4;
  return <View style={[styles.screen, { backgroundColor: colors.background, paddingTop }]}>{children}</View>;
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
