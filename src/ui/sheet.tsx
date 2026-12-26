import { useEffect, useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from './controls';
import { AppText } from './text';
import { GUTTER, useColors } from './theme';

export const SHEET_OPEN_MS = 260;

type Props = { title: string; onClose: () => void; children: ReactNode };

/** A bottom sheet over the current screen. Mount it to open, unmount it to close. */
export function Sheet({ title, onClose, children }: Props) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const fromScrim = useRef(false);
  const scrimReady = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      scrimReady.current = true;
    }, 400);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(180)} style={StyleSheet.absoluteFill}>
        <Pressable
          accessibilityLabel="Dismiss"
          onPressIn={() => {
            fromScrim.current = true;
          }}
          onPress={() => {
            if (fromScrim.current && scrimReady.current) onClose();
            fromScrim.current = false;
          }}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        />
      </Animated.View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.avoider}>
        <Animated.View
          entering={SlideInDown.duration(SHEET_OPEN_MS)}
          exiting={SlideOutDown.duration(200)}
          onStartShouldSetResponder={() => true}
          style={[styles.panel, { backgroundColor: colors.raised, paddingBottom: bottom + 16 }]}>
          <View style={styles.header}>
            <AppText size={20} weight="bold" style={styles.title}>
              {title}
            </AppText>
            <IconButton icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 10, justifyContent: 'flex-end', overflow: 'hidden' },
  avoider: { flex: 1, justifyContent: 'flex-end', pointerEvents: 'box-none' },
  panel: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '82%', paddingTop: 14 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: GUTTER, paddingRight: 12 },
  title: { flex: 1 },
  content: { paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: 8 },
});
