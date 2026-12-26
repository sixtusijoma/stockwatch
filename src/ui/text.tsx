import { Text, type TextProps } from 'react-native';
import { FONTS, useColors, type Colors } from './theme';

type Props = TextProps & {
  size?: number;
  weight?: keyof typeof FONTS;
  color?: keyof Colors;
};

export function AppText({ size = 15, weight = 'regular', color = 'text', style, ...props }: Props) {
  const colors = useColors();
  return (
    <Text
      maxFontSizeMultiplier={1.3}
      style={[
        { fontFamily: FONTS[weight], fontSize: size, color: colors[color], fontVariant: ['tabular-nums'] },
        size >= 24 && { letterSpacing: -0.02 * size },
        style,
      ]}
      {...props}
    />
  );
}
