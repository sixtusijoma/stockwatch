import { View } from 'react-native';
import type { CaptionLine } from './event-text';
import { AppText } from './text';

type Props = { lines: CaptionLine[]; size?: number };

/** Earnings caption and sheet lines, with Beat in green and Miss in red. */
export function EventLines({ lines, size = 13 }: Props) {
  return (
    <View>
      {lines.map((line, index) => (
        <AppText key={index} size={size} color="muted" style={{ lineHeight: size + 5 }}>
          {line.map((part, partIndex) => (
            <AppText
              key={partIndex}
              size={size}
              color={part.tone ?? 'muted'}
              weight={part.tone === 'up' || part.tone === 'down' ? 'semibold' : 'regular'}>
              {part.text}
            </AppText>
          ))}
        </AppText>
      ))}
    </View>
  );
}
