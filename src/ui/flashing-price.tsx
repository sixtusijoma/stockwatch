import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { changedDigits, FLASH_MS } from '../logic/flash';
import { FONTS, useColors } from './theme';

type Flash = { stable: string; changed: string; up: boolean };

type Props = {
  value: number;
  format: (value: number) => string;
  size?: number;
  weight?: keyof typeof FONTS;
  style?: TextStyle;
};

const TEXT_STYLE_KEYS = new Set([
  'color',
  'fontFamily',
  'fontSize',
  'fontStyle',
  'fontWeight',
  'fontVariant',
  'includeFontPadding',
  'letterSpacing',
  'lineHeight',
  'textAlign',
  'textAlignVertical',
  'textDecorationColor',
  'textDecorationLine',
  'textDecorationStyle',
  'textShadowColor',
  'textShadowOffset',
  'textShadowRadius',
  'textTransform',
  'writingDirection',
]);

/** Keeps caller Text styles working after the price is laid out as a row. */
function splitPriceStyle(style?: TextStyle): {
  container: ViewStyle;
  text: TextStyle;
  justifyContent?: ViewStyle['justifyContent'];
} {
  const text: TextStyle = {};
  const container: ViewStyle = {};
  if (style) {
    for (const [key, value] of Object.entries(style)) {
      if (TEXT_STYLE_KEYS.has(key)) (text as Record<string, unknown>)[key] = value;
      else (container as Record<string, unknown>)[key] = value;
    }
  }
  const align = text.textAlign;
  const justifyContent =
    align === 'right' || align === 'end' ? 'flex-end' : align === 'center' ? 'center' : undefined;
  return { container, text, justifyContent };
}

/** Flashes only the digits that changed, green on an uptick and red on a downtick. */
export function FlashingPrice({ value, format, size = 15, weight = 'medium', style }: Props) {
  const colors = useColors();
  const text = format(value);
  const previous = useRef({ value, text });
  const [fade] = useState(() => new Animated.Value(0));
  const flashGen = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animation = useRef<Animated.CompositeAnimation | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const { container, text: textStyle, justifyContent } = splitPriceStyle(style);

  const stopFlash = () => {
    animation.current?.stop();
    animation.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  useLayoutEffect(() => {
    const prior = previous.current;
    previous.current = { value, text };
    if (prior.text === text) return;

    stopFlash();
    const up = value >= prior.value;
    const id = ++flashGen.current;
    fade.setValue(1);
    setFlash({ ...changedDigits(prior.text, text), up });
    animation.current = Animated.timing(fade, {
      toValue: 0,
      duration: FLASH_MS,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.current.start(({ finished }) => {
      if (finished && flashGen.current === id) setFlash(null);
    });
    timer.current = setTimeout(() => {
      if (flashGen.current === id) setFlash(null);
    }, FLASH_MS);
  }, [fade, text, value]);

  useEffect(
    () => () => {
      flashGen.current += 1;
      stopFlash();
    },
    [fade],
  );

  const font: TextStyle = {
    fontFamily: FONTS[weight],
    fontSize: size,
    fontVariant: ['tabular-nums'],
    ...textStyle,
    color: textStyle.color ?? colors.text,
  };
  const tone = flash ? (flash.up ? colors.up : colors.down) : colors.text;

  return (
    <View
      accessible
      accessibilityLabel={text}
      style={[styles.row, justifyContent ? { justifyContent } : null, container]}>
      {flash ? (
        <>
          {flash.stable.length > 0 ? (
            <Text maxFontSizeMultiplier={1.3} style={font}>
              {flash.stable}
            </Text>
          ) : null}
          <View>
            <Text maxFontSizeMultiplier={1.3} style={font}>
              {flash.changed}
            </Text>
            <Animated.Text
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              maxFontSizeMultiplier={1.3}
              // @ts-expect-error dataSet is the web hook Playwright reads
              dataSet={{ flash: flash.up ? 'up' : 'down', digits: flash.changed }}
              style={[font, styles.overlay, { color: tone, opacity: fade }]}>
              {flash.changed}
            </Animated.Text>
          </View>
        </>
      ) : (
        <Text maxFontSizeMultiplier={1.3} style={font}>
          {text}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline' },
  overlay: { position: 'absolute', left: 0, top: 0 },
});
