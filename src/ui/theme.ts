import { useColorScheme, useWindowDimensions } from 'react-native';
import { fedMove } from '../logic/macro';
import type { EventCategory, Marker } from '../logic/markers';

const light = {
  background: '#FFFFFF',
  raised: '#FFFFFF',
  fill: '#F2F3F5',
  text: '#0A0B0D',
  muted: '#6B7078',
  hairline: '#E8E9EC',
  up: '#00963F',
  down: '#E0321C',
  m2: '#B27700',
  scrim: 'rgba(10, 11, 13, 0.35)',
};

const dark: typeof light = {
  background: '#000000',
  raised: '#16171A',
  fill: '#1E2023',
  text: '#FFFFFF',
  muted: '#9297A0',
  hairline: '#24262A',
  up: '#00D964',
  down: '#FF5A45',
  m2: '#F0B429',
  scrim: 'rgba(0, 0, 0, 0.6)',
};

export type Colors = typeof light;

export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);

export const EVENT_COLORS: Record<EventCategory, string> = {
  fomc: '#3B82F6',
  earnings: '#8B5CF6',
  cpi: '#F97316',
  pce: '#EC4899',
  jobs: '#14B8A6',
  gdp: '#84CC16',
  ppi: '#FACC15',
};

const LIGHT_EVENT_COLORS: Record<EventCategory, string> = { ...EVENT_COLORS, ppi: '#CA8A04' };

export const useEventColors = (): Record<EventCategory, string> =>
  useColorScheme() === 'dark' ? EVENT_COLORS : LIGHT_EVENT_COLORS;

/** Fed hikes use the down red, cuts the up green, and holds the usual Fed blue. */
export function markerColor(marker: Marker, colors: Colors, eventColors: Record<EventCategory, string>): string {
  if (marker.event.type !== 'fomc') return eventColors[marker.category];
  const move = fedMove(marker.event.decision);
  if (move === 'hike') return colors.down;
  if (move === 'cut') return colors.up;
  return eventColors.fomc;
}

export const FONTS = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

const MAX_WIDTH = 560;
export const GUTTER = 20;

/** The app is a phone-width column, including on a wide browser window. */
export const useColumnWidth = () => Math.min(useWindowDimensions().width, MAX_WIDTH);
