import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, SectionList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSearchQuotes, useSymbolSearch, useTopCrypto } from '../data/queries';
import { quoteFromHit, searchCommodities, type YahooQuote } from '../data/yahoo';
import { CRYPTO_PAIRS, displaySymbol, isCryptoPair, KIND_LABELS, MARKET_HEADER } from '../logic/assets';
import { formatPercent, formatQuote } from '../logic/format';
import { matchCrypto, searchView, type SearchHit } from '../logic/search';
import type { Quote } from '../logic/types';
import { useLiveQuote } from '../state/live';
import { useSaved } from '../state/store';
import { Button, IconButton, Loading, Notice } from '../ui/controls';
import { leave } from '../ui/leave';
import { Screen } from '../ui/screen';
import { AppText } from '../ui/text';
import { FONTS, GUTTER, useColors } from '../ui/theme';

const suggest = (kind: SearchHit['kind'], exchange: string, names: Record<string, string>): SearchHit[] =>
  Object.entries(names).map(([symbol, name]) => ({ symbol, name, kind, exchange }));

const SUGGESTIONS = [
  { title: 'Stocks', data: suggest('stock', 'NASDAQ', { TSLA: 'Tesla, Inc.', META: 'Meta Platforms, Inc.', GOOGL: 'Alphabet Inc.' }) },
  { title: 'ETFs', data: suggest('etf', 'NYSEArca', { VTI: 'Vanguard Total Stock Market', GLD: 'SPDR Gold Shares', IWM: 'iShares Russell 2000' }) },
  {
    title: 'Crypto',
    data: suggest('crypto', 'Crypto', { 'BTC-USD': 'Bitcoin', 'ETH-USD': 'Ethereum', 'ETH-BTC': 'Ethereum BTC', 'SOL-USD': 'Solana' }),
  },
  { title: 'Commodities', data: ['gold', 'silver', 'natural gas', 'copper'].flatMap(searchCommodities) },
];

const TYPING_PAUSE_MS = 180;

function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

const waitingQuote = (hit: SearchHit): Quote => ({
  symbol: hit.symbol,
  name: hit.name,
  kind: hit.kind,
  exchange: hit.exchange,
  price: 0,
  change: 0,
  changePct: 0,
  at: 0,
  isOpen: false,
});

export default function SearchScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { target } = useLocalSearchParams<{ target?: string }>();
  const forHeader = target === 'header';
  const { activeList } = useSaved();
  const [text, setText] = useState('');
  const query = useSettled(text.trim());
  const remote = useSymbolSearch(query);
  const { data: coins = [] } = useTopCrypto();

  const isSettled = query === text.trim();
  const view = searchView(
    text,
    [...searchCommodities(text.trim()), ...matchCrypto(text, [...coins, ...CRYPTO_PAIRS])],
    isSettled ? remote : { status: 'pending' },
  );
  const sections = forHeader
    ? [
        {
          title: 'Markets',
          data: MARKET_HEADER.map(({ symbol, name }) => ({
            symbol,
            name,
            kind: symbol.startsWith('^') ? ('index' as const) : isCryptoPair(symbol) ? ('crypto' as const) : symbol.endsWith('=X') ? ('currency' as const) : ('commodity' as const),
            exchange: '',
          })),
        },
        ...SUGGESTIONS,
      ]
    : SUGGESTIONS;
  const listed = view.kind === 'suggestions' ? sections.flatMap((section) => section.data) : view.kind === 'results' ? view.hits : [];
  const quoteKey = useSettled([...new Set(listed.map((hit) => hit.symbol))].sort().join(','));
  const { data: rows = {} } = useSearchQuotes(quoteKey === '' ? [] : quoteKey.split(','));
  const listProps = {
    keyboardShouldPersistTaps: 'handled',
    keyExtractor: (hit: SearchHit) => hit.symbol,
    renderItem: ({ item }: { item: SearchHit }) => <Hit hit={item} forHeader={forHeader} row={rows[item.symbol]} />,
    contentContainerStyle: { paddingBottom: bottom + 24 },
  } as const;

  return (
    <Screen>
      <View style={styles.header}>
        <View style={[styles.field, { backgroundColor: colors.fill }]}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search symbols"
            placeholder="Name or symbol"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            value={text}
            onChangeText={setText}
            style={[styles.input, { color: colors.text }]}
          />
          {text !== '' && (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => setText('')}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={leave}>
          <AppText weight="semibold">Done</AppText>
        </Pressable>
      </View>
      <AppText size={13} color="muted" style={styles.context}>
        {forHeader ? 'Adding to the market header' : `Adding to ${activeList.name}`}
      </AppText>

      {view.kind === 'suggestions' && (
        <SectionList
          {...listProps}
          sections={sections}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <AppText size={18} weight="bold" style={styles.section}>
              {section.title}
            </AppText>
          )}
        />
      )}
      {view.kind === 'results' && <FlatList {...listProps} data={view.hits} />}
      {view.kind === 'searching' && <Loading />}
      {view.kind === 'empty' && (
        <Notice
          title={`No matches for “${text.trim()}”`}
          detail={
            forHeader
              ? 'Search covers indexes, stocks, ETFs, crypto, currencies and major commodities.'
              : 'Search covers US stocks and ETFs, crypto and major commodities.'
          }
        />
      )}
      {view.kind === 'failed' && (
        <Notice title="Search didn’t load" detail="Check your connection.">
          <Button label="Try again" onPress={() => void remote.refetch()} />
        </Notice>
      )}
    </Screen>
  );
}

function Hit({ hit, forHeader, row }: { hit: SearchHit; forHeader: boolean; row?: YahooQuote }) {
  const colors = useColors();
  const { activeList, saved, dispatch } = useSaved();
  const isAdded = forHeader ? saved.header.includes(hit.symbol) : activeList.symbols.includes(hit.symbol);
  const fetched = useMemo(() => quoteFromHit(hit, row), [hit, row]);
  const waiting = useMemo(() => waitingQuote(hit), [hit]);
  const quote = useLiveQuote(fetched ?? waiting);
  const priced = Number.isFinite(quote.price) && quote.price !== 0;
  const tone = quote.changePct > 0 ? 'up' : quote.changePct < 0 ? 'down' : 'muted';
  const toggle = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (forHeader) dispatch({ type: 'toggleHeader', symbol: hit.symbol });
    else dispatch({ type: 'toggleSymbol', id: activeList.id, symbol: hit.symbol });
  };
  return (
    <View style={styles.hit}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${hit.name}`}
        style={styles.hitMain}
        onPress={() => router.push({ pathname: '/asset/[symbol]', params: { symbol: hit.symbol } })}>
        <View style={styles.hitText}>
          <AppText size={16} weight="semibold" numberOfLines={1}>
            {displaySymbol(hit.symbol)}
          </AppText>
          <AppText size={13} color="muted" numberOfLines={1}>
            {[hit.name, hit.kind === 'stock' ? hit.exchange : KIND_LABELS[hit.kind]].join(' · ')}
          </AppText>
        </View>
        <View style={styles.price}>
          {priced && (
            <>
              <AppText size={16} weight="medium">
                {formatQuote(quote.kind, quote.price, quote)}
              </AppText>
              <AppText size={13} weight="medium" color={tone}>
                {formatPercent(quote.changePct)}
              </AppText>
            </>
          )}
        </View>
      </Pressable>
      <IconButton
        icon={isAdded ? 'checkmark-circle' : 'add-circle-outline'}
        color={isAdded ? colors.up : colors.text}
        label={isAdded ? `Remove ${hit.name}` : `Add ${hit.name}`}
        onPress={toggle}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: GUTTER, paddingTop: 6 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 22, paddingHorizontal: 14 },
  input: { flex: 1, minWidth: 0, height: 44, fontSize: 16, fontFamily: FONTS.medium, outlineStyle: 'solid', outlineWidth: 0 },
  context: { paddingHorizontal: GUTTER, paddingTop: 10, paddingBottom: 4 },
  section: { paddingHorizontal: GUTTER, paddingTop: 18, paddingBottom: 4 },
  hit: { flexDirection: 'row', alignItems: 'center', paddingLeft: GUTTER, paddingRight: 12, height: 62 },
  hitMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', height: 62, gap: 12 },
  hitText: { flex: 1, minWidth: 0, height: 62, justifyContent: 'center', gap: 2 },
  price: { minWidth: 92, flexShrink: 0, alignItems: 'flex-end', justifyContent: 'center', gap: 2 },
});
