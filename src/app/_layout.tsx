import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LivePricesProvider } from '../state/live';
import { AppStateProvider } from '../state/store';
import { Button, Loading, Notice } from '../ui/controls';
import { useColors, useColumnWidth } from '../ui/theme';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 10_000 } } });

/** Stops price polling while the app is in the background. React Query already does this on the web. */
function usePauseInBackground() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => subscription.remove();
  }, []);
}

export default function RootLayout() {
  usePauseInBackground();
  const colors = useColors();
  const width = useColumnWidth();
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar style="auto" />
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <View style={[styles.column, { width }]}>
            <AppStateProvider
              fallback={(state, dispatch) =>
                state.status === 'loading' ? (
                  <Loading />
                ) : (
                  <Notice title="Couldn’t read your watchlists" detail="They haven’t been changed.">
                    <Button label="Try again" onPress={() => dispatch({ type: 'reload' })} />
                  </Notice>
                )
              }>
              <LivePricesProvider>
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
                  <Stack.Screen name="index" />
                  <Stack.Screen name="asset/[symbol]" />
                  <Stack.Screen name="search" options={{ animation: 'slide_from_bottom' }} />
                  <Stack.Screen name="edit/[id]" options={{ presentation: 'modal' }} />
                </Stack>
              </LivePricesProvider>
            </AppStateProvider>
          </View>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center' },
  column: { flex: 1 },
});
