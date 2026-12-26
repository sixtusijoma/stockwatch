import type { Point, Quote } from './types';

export type WatchRow = { quote: Quote; points: Point[] };

/** `missing` means Yahoo answered without this symbol, as it does for delisted ones. */
export type RowView = { kind: 'waiting' } | { kind: 'missing' } | { kind: 'ready'; row: WatchRow };

type Rows = { data?: Record<string, WatchRow>; isPlaceholderData: boolean };

/** While a changed list downloads, `rows` still holds the previous one, whose shared symbols stay usable. */
export function rowView(symbol: string, { data, isPlaceholderData }: Rows): RowView {
  const row = data?.[symbol];
  if (row) return { kind: 'ready', row };
  return data && !isPlaceholderData ? { kind: 'missing' } : { kind: 'waiting' };
}
