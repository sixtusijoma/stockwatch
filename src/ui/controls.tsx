import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from './text';
import { useColors } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

type IconButtonProps = { icon: IconName; label: string; onPress: () => void; color?: string; disabled?: boolean };

export function IconButton({ icon, label, onPress, color, disabled }: IconButtonProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.25 : pressed ? 0.5 : 1 }]}>
      <Ionicons name={icon} size={24} color={color ?? colors.text} />
    </Pressable>
  );
}

type PillProps = { label: string; selected: boolean; onPress: () => void };

export function Pill({ label, selected, onPress }: PillProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: selected ? colors.text : colors.fill, opacity: pressed ? 0.6 : 1 },
      ]}>
      <AppText size={13} weight="semibold" color={selected ? 'background' : 'text'}>
        {label}
      </AppText>
    </Pressable>
  );
}

type SegmentsProps<T> = { options: { value: T; label: string }[]; selected: T; onSelect: (value: T) => void };

/** A choice between alternatives, unlike pills, which switch on and off separately. */
export function Segments<T extends string>({ options, selected, onSelect }: SegmentsProps<T>) {
  const colors = useColors();
  return (
    <View accessibilityRole="tablist" style={[styles.segments, { backgroundColor: colors.fill }]}>
      {options.map(({ value, label }) => {
        const isSelected = value === selected;
        return (
          <Pressable
            key={value}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onSelect(value)}
            style={[styles.segment, isSelected && { backgroundColor: colors.text }]}>
            <AppText size={13} weight="semibold" color={isSelected ? 'background' : 'muted'}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

type ButtonProps = { label: string; onPress: () => void; tone?: 'primary' | 'quiet' | 'danger'; disabled?: boolean };

export function Button({ label, onPress, tone = 'primary', disabled }: ButtonProps) {
  const colors = useColors();
  const background = { primary: colors.text, quiet: colors.fill, danger: colors.down }[tone];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: disabled ? 0.3 : pressed ? 0.7 : 1 },
      ]}>
      <AppText weight="semibold" color={tone === 'quiet' ? 'text' : 'background'}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** A centered message for loading, empty and failed areas. */
export function Notice({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <View style={styles.notice}>
      <AppText weight="semibold" size={17} style={styles.centered}>
        {title}
      </AppText>
      {detail && (
        <AppText color="muted" size={14} style={[styles.centered, { lineHeight: 20 }]}>
          {detail}
        </AppText>
      )}
      {children}
    </View>
  );
}

export function Loading() {
  const colors = useColors();
  return (
    <View style={styles.notice} accessibilityLabel="Loading">
      <ActivityIndicator color={colors.muted} />
    </View>
  );
}

const styles = StyleSheet.create({
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17 },
  segments: { flexDirection: 'row', borderRadius: 17 },
  segment: { height: 34, paddingHorizontal: 14, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  button: { height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  notice: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  centered: { textAlign: 'center' },
});
