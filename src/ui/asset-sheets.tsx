import Ionicons from '@expo/vector-icons/Ionicons';
import { openBrowserAsync } from 'expo-web-browser';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatMonth, formatTrillions } from '../logic/format';
import type { GlobalM2 } from '../logic/m2';
import type { EventCategory, PlacedMarker } from '../logic/markers';
import type { Loadable } from '../logic/types';
import { useSaved } from '../state/store';
import { Button, IconButton, Loading, Notice } from './controls';
import { EventLines } from './event-lines';
import { describeEvent, EVENT_DESCRIPTIONS, EVENT_LABELS } from './event-text';
import { Sheet } from './sheet';
import { AppText } from './text';
import { markerColor, useColors, useEventColors } from './theme';

type RowProps = { title: string; detail: string; children: ReactNode };

function SheetRow({ title, detail, children }: RowProps) {
  return (
    <View style={styles.row}>
      <View style={styles.grow}>
        <AppText size={16} weight="semibold">
          {title}
        </AppText>
        <AppText size={13} color="muted">
          {detail}
        </AppText>
      </View>
      {children}
    </View>
  );
}

function Toggle({ isOn, color }: { isOn: boolean; color: string }) {
  const colors = useColors();
  return (
    <View style={[styles.track, { backgroundColor: isOn ? color : colors.hairline, alignItems: isOn ? 'flex-end' : 'flex-start' }]}>
      <View style={styles.thumb} />
    </View>
  );
}

export function EventsSheet({ categories, onClose }: { categories: EventCategory[]; onClose: () => void }) {
  const eventColors = useEventColors();
  const { saved, dispatch } = useSaved();
  return (
    <Sheet title="Events on the chart" onClose={onClose}>
      {categories.map((category) => (
        <Pressable
          key={category}
          accessibilityRole="switch"
          accessibilityLabel={EVENT_LABELS[category]}
          accessibilityState={{ checked: saved.chart.events.includes(category) }}
          onPress={() => dispatch({ type: 'toggleEvents', category })}>
          <SheetRow title={EVENT_LABELS[category]} detail={EVENT_DESCRIPTIONS[category]}>
            <Toggle isOn={saved.chart.events.includes(category)} color={eventColors[category]} />
          </SheetRow>
        </Pressable>
      ))}
      <AppText size={13} color="muted" style={styles.footnote}>
        Each line sits on the day the news came out, not the period it covers. Tap a line, or drag onto it, for the details.
      </AppText>
    </Sheet>
  );
}

const M2_SOURCES = {
  US: 'Federal Reserve, via FRED',
  'Euro area': 'European Central Bank',
  Japan: 'Bank of Japan',
  China: 'People’s Bank of China, via Eastmoney',
};

type M2SheetProps = { m2: Loadable<GlobalM2>; onRetry: () => void; onClose: () => void };

export function M2Sheet({ m2, onRetry, onClose }: M2SheetProps) {
  return (
    <Sheet title="What Global M2 covers" onClose={onClose}>
      {m2.status === 'pending' && <Loading />}
      {m2.status === 'error' && (
        <Notice title="Money supply didn’t load">
          <Button label="Try again" onPress={onRetry} />
        </Notice>
      )}
      {m2.status === 'success' && (
        <>
          {m2.data.coverage.map(({ economy, from, to, latestUsd }) => (
            <SheetRow
              key={economy}
              title={economy}
              detail={`${M2_SOURCES[economy]}\n${formatMonth(from)} to ${formatMonth(to)}`}>
              <AppText weight="semibold">{formatTrillions(latestUsd)}</AppText>
            </SheetRow>
          ))}
          <AppText size={13} color="muted" style={styles.footnote}>
            The line adds up these four economies, not the whole world. It runs for the months all four report,{' '}
            {monthRange(m2.data)}. Amounts are converted to dollars at each month’s average exchange rate, so
            a stronger or weaker dollar moves the line too. It has its own scale, on the right.
          </AppText>
        </>
      )}
    </Sheet>
  );
}

const monthRange = ({ points }: GlobalM2) =>
  [points[0], points[points.length - 1]].map(({ t }) => formatMonth(new Date(t).toISOString())).join(' to ');

type MarkerSheetProps = { markers: PlacedMarker[]; index: number; onSelect: (id: string) => void; onClose: () => void };

export function MarkerSheet({ markers, index, onSelect, onClose }: MarkerSheetProps) {
  const eventColors = useEventColors();
  const colors = useColors();
  const marker = markers[index];
  const { event } = marker;
  const { title, caption, results, released, figures, note, link } = describeEvent(event);
  return (
    <Sheet title={title} onClose={onClose}>
      <View style={styles.released}>
        <View style={[styles.dot, { backgroundColor: markerColor(marker, colors, eventColors) }]} />
        <AppText color="muted">{released}</AppText>
      </View>
      {results && results.length > 0 ? (
        <View style={styles.caption}>
          <EventLines lines={results} size={15} />
        </View>
      ) : (
        caption !== title && (
          <AppText size={15} weight="medium" style={styles.caption}>
            {caption}
          </AppText>
        )
      )}
      {figures.length > 0 && (
        <View style={styles.figures}>
          {figures.map(({ value, label }) => (
            <View key={label} style={styles.figure}>
              <AppText size={22} weight="bold">
                {value}
              </AppText>
              <AppText size={13} color="muted">
                {label}
              </AppText>
            </View>
          ))}
        </View>
      )}
      <AppText size={13} color="muted" style={styles.footnote}>
        {note}
      </AppText>
      {link && (
        <Pressable accessibilityRole="link" onPress={() => void openBrowserAsync(link.url)} style={styles.link}>
          <AppText weight="semibold">{link.label}</AppText>
          <Ionicons name="open-outline" size={16} color={colors.text} />
        </Pressable>
      )}
      <View style={styles.stepper}>
        <IconButton
          icon="chevron-back"
          label="Previous event"
          disabled={index === 0}
          onPress={() => onSelect(markers[index - 1].id)}
        />
        <AppText size={13} color="muted">
          {index + 1} of {markers.length} on this chart
        </AppText>
        <IconButton
          icon="chevron-forward"
          label="Next event"
          disabled={index === markers.length - 1}
          onPress={() => onSelect(markers[index + 1].id)}
        />
      </View>
    </Sheet>
  );
}

type SaveSheetProps = { symbol: string; onNew: () => void; onClose: () => void };

export function SaveSheet({ symbol, onNew, onClose }: SaveSheetProps) {
  const colors = useColors();
  const { saved, dispatch } = useSaved();
  return (
    <Sheet title="Save to lists" onClose={onClose}>
      {saved.lists.map(({ id, name, symbols }) => {
        const isSaved = symbols.includes(symbol);
        return (
          <Pressable
            key={id}
            accessibilityRole="checkbox"
            accessibilityLabel={name}
            accessibilityState={{ checked: isSaved }}
            onPress={() => dispatch({ type: 'toggleSymbol', id, symbol })}
            style={styles.row}>
            <AppText size={16} weight="semibold" style={styles.grow}>
              {name}
            </AppText>
            <Ionicons
              name={isSaved ? 'checkmark-circle' : 'ellipse-outline'}
              size={26}
              color={isSaved ? colors.up : colors.muted}
            />
          </Pressable>
        );
      })}
      <View style={styles.footnote}>
        <Button label="New list" tone="quiet" onPress={onNew} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 60, paddingVertical: 8 },
  grow: { flex: 1, gap: 2 },
  track: { width: 48, height: 28, borderRadius: 14, padding: 3 },
  thumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  footnote: { paddingTop: 12, lineHeight: 19 },
  released: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  figures: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 16, paddingTop: 20 },
  figure: { width: '46%', flexGrow: 1, gap: 2 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 16 },
  caption: { paddingTop: 10 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 16, marginHorizontal: -8 },
});
