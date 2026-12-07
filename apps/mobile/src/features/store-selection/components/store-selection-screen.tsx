/**
 * Store selection screen (#16): loads stores from the backend, shows loading,
 * empty and error states, and makes the chosen store the active store (#15).
 */
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNavigation } from '@/components/bottom-navigation';
import { getApiBaseUrl } from '@/config/integration';
import { useActiveStore, type Store } from '@/features/store-selection/active-store';
import StoreCard from '@/features/store-selection/components/store';
import { fetchStores, StoreListError } from '@/features/store-selection/store-api';

const colors = {
  background: '#F5F7FA',
  surface: '#FFFFFF',
  text: '#203D5D',
  mutedText: '#4A6380',
};

type LoadState =
  | { status: 'loading' }
  | { status: 'loaded'; stores: Store[] }
  | { status: 'error'; message: string };

type Props = {
  /** Injected for tests. */
  loadStores?: (signal: AbortSignal) => Promise<Store[]>;
};

const defaultLoadStores = (signal: AbortSignal) => fetchStores({ baseUrl: getApiBaseUrl(), signal });

export function StoreSelectionScreen({ loadStores = defaultLoadStores }: Props) {
  const { activeStore, setActiveStore } = useActiveStore();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    loadStores(controller.signal)
      .then((stores) => {
        if (!controller.signal.aborted) setState({ status: 'loaded', stores });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message = error instanceof StoreListError ? error.message : "Couldn't load stores.";
        setState({ status: 'error', message });
      });
    return () => controller.abort();
  }, [loadStores, attempt]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const pickStore = (store: Store) => {
    setActiveStore(store);
    goBack();
  };

  const stores = state.status === 'loaded' ? state.stores : [];
  const matches = stores.filter((store) => store.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selectedStore = matches.find((store) => store.id === activeStore?.id);
  const otherStores = matches.filter((store) => store.id !== activeStore?.id);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.page}>
        <View style={styles.topBar}>
          <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} style={styles.backButton}>
            <SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} size={28} tintColor={colors.text} />
          </Pressable>
          <Text style={styles.heading} accessibilityRole="header">
            Stores
          </Text>
        </View>

        <View style={styles.search}>
          <TextInput value={query} onChangeText={setQuery} placeholder="Type store name..." placeholderTextColor={colors.mutedText} accessibilityLabel="Search stores" style={styles.searchInput} />
          <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={20} tintColor={colors.text} />
        </View>
        {state.status === 'loading' ? (
          <View style={styles.center} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.text} size="large" />
            <Text style={styles.message}>Loading stores…</Text>
          </View>
        ) : state.status === 'error' ? (
          <View style={styles.center} accessibilityLiveRegion="polite">
            <Text style={styles.title}>Couldn&apos;t load stores</Text>
            <Text style={styles.message}>{state.message}</Text>
            <PrimaryButton label="Try again" onPress={() => setAttempt((n) => n + 1)} />
          </View>
        ) : (
          <FlatList
            style={styles.listContainer}
            data={otherStores}
            keyExtractor={(store) => store.id}
            contentContainerStyle={[styles.list, matches.length === 0 && styles.emptyList]}
            ListHeaderComponent={
              matches.length > 0 ? (
                <View style={styles.sections}>
                  {selectedStore ? (
                    <>
                      <Text style={styles.sectionTitle}>Chosen Store</Text>
                      <StoreCard store={selectedStore} selected onPress={() => pickStore(selectedStore)} />
                    </>
                  ) : null}
                  {otherStores.length > 0 ? <Text style={styles.sectionTitle}>Stores</Text> : null}
                </View>
              ) : undefined
            }
            renderItem={({ item }) => (
              <StoreCard store={item} selected={item.id === activeStore?.id} onPress={() => pickStore(item)} />
            )}
            ListEmptyComponent={
              matches.length > 0 ? undefined : (
                <View style={styles.center}>
                  <Text style={styles.title}>{stores.length > 0 ? 'No matching stores' : 'No stores available yet'}</Text>
                  <Text style={styles.message}>{stores.length > 0 ? 'Try another store name.' : 'There are no stores to shop in right now. Check again later.'}</Text>
                  {stores.length === 0 ? <PrimaryButton label="Refresh" onPress={() => setAttempt((n) => n + 1)} /> : null}
                </View>
              )
            }
          />
        )}
        <BottomNavigation />
      </View>
    </SafeAreaView>
  );
}

function PrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.primaryButton, pressed && { opacity: 0.7 }]}>
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  page: {
    flex: 1,
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 60,
    paddingVertical: 28,
  },
  backButton: {
    position: 'absolute',
    left: 12,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    fontSize: 24,
    fontWeight: '700',
    color: '#111827',
    textAlign: 'center',
  },
  search: { marginHorizontal: 24, marginBottom: 16, paddingHorizontal: 16, minHeight: 48, borderRadius: 8, backgroundColor: '#DFE8F2', flexDirection: 'row', alignItems: 'center' },
  searchInput: { flex: 1, color: colors.text, fontSize: 14 },
  listContainer: { flex: 1 },
  sections: { gap: 10 },
  sectionTitle: { color: colors.mutedText, fontSize: 16, marginTop: 8 },
  list: {
    gap: 10,
    paddingHorizontal: 24,
    paddingBottom: 40,
  },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
  },
  message: {
    fontSize: 15,
    color: colors.mutedText,
    textAlign: 'center',
    marginBottom: 4,
  },
  primaryButton: {
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: colors.surface,
    fontSize: 16,
    fontWeight: '600',
  },
});
