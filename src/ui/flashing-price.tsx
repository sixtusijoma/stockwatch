import { useEffect, useRef, useState } from 'react';
import { Text, type TextStyle } from 'react-native';
import { changedDigits, FLASH_MS } from '../logic/flash';
import { FONTS, useColors } from './theme';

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
  const [flash, setFlash] = useState<{ stable: string; changed: string; up: boolean } | null>(null);

  useEffect(() => {
    if (previous.current.text === text) {
      previous.current = { value, text };
      return;
    }
    const up = value >= previous.current.value;
    setFlash({ ...changedDigits(previous.current.text, text), up });
    previous.current = { value, text };
    const timer = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [text, value]);

  const color = flash ? (flash.up ? colors.up : colors.down) : colors.text;
  return (
    <Text
      accessibilityLabel={text}
      maxFontSizeMultiplier={1.3}
      style={[{ fontFamily: FONTS[weight], fontSize: size, color: colors.text, fontVariant: ['tabular-nums'] }, style]}>
      {flash ? (
        <>
          {flash.stable}
          <Text
            // @ts-expect-error dataSet is the web hook Playwright reads
            dataSet={{ flash: flash.up ? 'up' : 'down', digits: flash.changed }}
            style={{ color, transitionProperty: 'color', transitionDuration: '300ms' } as TextStyle}>
            {flash.changed}
          </Text>
        </>
      ) : (
        text
      )}
    </Text>
  );
}
