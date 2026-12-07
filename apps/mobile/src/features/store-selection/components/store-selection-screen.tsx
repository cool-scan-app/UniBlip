/**
 * Store selection screen (#16): loads stores from the backend, shows loading,
 * empty and error states, and makes the chosen store the active store (#15).
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppNavigation } from '@/components/app-navigation';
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

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.page}>
        <View style={styles.watermarkContainer} pointerEvents="none" aria-hidden>
          <Image source={require('../../../../assets/images/uniblip-loading-logo.svg')} style={styles.watermark} contentFit="contain" />
        </View>

        <View style={styles.topBar}>
          <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} style={styles.backButton}>
            <SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} size={28} tintColor={colors.text} />
          </Pressable>
          <Text style={styles.heading} accessibilityRole="header">
            Choose a store
          </Text>
          <Image
            source={require('../../../../assets/images/uniblip-small-logo.svg')}
            style={styles.logo}
            contentFit="contain"
            accessible
            accessibilityLabel="UniBlip"
          />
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
            style={styles.scroll}
            data={state.stores}
            keyExtractor={(store) => store.id}
            contentContainerStyle={[styles.list, state.stores.length === 0 && styles.emptyList]}
            ListHeaderComponent={
              state.stores.length > 0 ? (
                <Text style={styles.message}>Pick the store you are shopping in. Products and prices come from that store.</Text>
              ) : undefined
            }
            renderItem={({ item }) => (
              <StoreCard store={item} selected={item.id === activeStore?.id} onPress={() => pickStore(item)} />
            )}
            ListEmptyComponent={
              <View style={styles.center}>
                <Text style={styles.title}>No stores available yet</Text>
                <Text style={styles.message}>There are no stores to shop in right now. Check again later.</Text>
                <PrimaryButton label="Refresh" onPress={() => setAttempt((n) => n + 1)} />
              </View>
            }
          />
        )}
        {/* Already on the picker, so Scan without a store only needs to explain itself. */}
        <AppNavigation onStoreRequired={() => AccessibilityInfo.announceForAccessibility('Choose a store before scanning.')} />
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
  watermarkContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  watermark: {
    width: '55%',
    maxWidth: 221,
    aspectRatio: 1783 / 1756,
    opacity: 0.025,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  backButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    flex: 1,
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  logo: {
    width: 40,
    height: 40,
    marginRight: 8,
  },
  scroll: {
    flex: 1,
  },
  list: {
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 24,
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
