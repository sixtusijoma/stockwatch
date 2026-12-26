import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, type TextStyle } from 'react-native';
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

/** Flashes only the digits that changed, green on an uptick and red on a downtick. */
export function FlashingPrice({ value, format, size = 15, weight = 'medium', style }: Props) {
  const colors = useColors();
  const text = format(value);
  const previous = useRef({ value, text });
  const [fade] = useState(() => new Animated.Value(1));
  const flashGen = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animation = useRef<Animated.CompositeAnimation | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);

  const stopFlash = () => {
    animation.current?.stop();
    animation.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(() => {
    const prior = previous.current;
    previous.current = { value, text };
    if (prior.text === text) return;

    stopFlash();
    const up = value >= prior.value;
    const id = ++flashGen.current;
    setFlash({ ...changedDigits(prior.text, text), up });
    fade.setValue(0);
    animation.current = Animated.timing(fade, {
      toValue: 1,
      duration: FLASH_MS,
      easing: Easing.linear,
      useNativeDriver: false,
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

  const tone = flash ? (flash.up ? colors.up : colors.down) : colors.text;
  const color = flash ? fade.interpolate({ inputRange: [0, 1], outputRange: [tone, colors.text] }) : colors.text;
  return (
    <Text
      accessibilityLabel={text}
      maxFontSizeMultiplier={1.3}
      style={[{ fontFamily: FONTS[weight], fontSize: size, color: colors.text, fontVariant: ['tabular-nums'] }, style]}>
      {flash ? (
        <>
          {flash.stable}
          <Animated.Text
            // @ts-expect-error dataSet is the web hook Playwright reads
            dataSet={{ flash: flash.up ? 'up' : 'down', digits: flash.changed }}
            style={{ color }}>
            {flash.changed}
          </Animated.Text>
        </>
      ) : (
        text
      )}
    </Text>
  );
}
