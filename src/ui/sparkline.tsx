import { memo } from 'react';
import Svg, { Line, Path } from 'react-native-svg';
import { linePath, valueRange, yIn } from '../logic/chart-scale';
import type { Point } from '../logic/types';
import { useColors } from './theme';

const WIDTH = 72;
const HEIGHT = 32;

type Props = { points: Point[]; baseline: number; color: string };

export const Sparkline = memo(function Sparkline({ points, baseline, color }: Props) {
  const colors = useColors();
  const y = yIn(valueRange([...points.map((point) => point.v), baseline]), 2, HEIGHT - 2);
  const path = linePath(points.map((point, i) => ({ x: (WIDTH * i) / Math.max(1, points.length - 1), y: y(point.v) })));
  return (
    <Svg width={WIDTH} height={HEIGHT}>
      <Line x1={0} x2={WIDTH} y1={y(baseline)} y2={y(baseline)} stroke={colors.muted} strokeOpacity={0.5} strokeDasharray="1.5 4" />
      <Path d={path} stroke={color} strokeWidth={1.5} fill="none" strokeLinejoin="round" />
    </Svg>
  );
});
