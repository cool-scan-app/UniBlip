import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppNavigation } from '@/components/app-navigation';
import { isValidStore, useActiveStore } from '@/features/store-selection/active-store';

const STORE_HINT = 'Choose a store before scanning, so we can find products in the right catalog.';

const colors = {
  background: '#F5F7FA',
  surface: '#FFFFFF',
  placeholder: '#DFE8F2',
  text: '#203D5D',
};

export default function HomeScreen() {
  const { activeStore } = useActiveStore();
  const [showStoreHint, setShowStoreHint] = useState(false);
  const hasStore = isValidStore(activeStore);

  // Scanning needs an active store (#20). Without one, explain why instead.
  const explainStoreRequired = () => {
    setShowStoreHint(true);
    AccessibilityInfo.announceForAccessibility(STORE_HINT);
  };

  const openStorePicker = () => {
    router.push('/store-picker');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar style="dark" />
      <View style={styles.page}>
        <View style={styles.watermarkContainer} pointerEvents="none" aria-hidden>
          <Image
            source={require('../../assets/images/uniblip-loading-logo.svg')}
            style={styles.watermark}
            contentFit="contain"
          />
        </View>
        <View style={styles.header}>
          <Image
            source={require('../../assets/images/uniblip-small-logo.svg')}
            style={styles.logo}
            contentFit="contain"
            accessible
            accessibilityLabel="UniBlip"
          />
          <Pressable
            style={styles.storeSelector}
            accessible
            accessibilityRole="button"
            accessibilityLabel={hasStore ? `Current store: ${activeStore.name}. Change store` : 'Choose a store'}
            testID="store-selector"
            onPress={openStorePicker}>
            <View style={styles.storeSelectorBackground}>
              <Text style={styles.storeText} numberOfLines={1}>{hasStore ? activeStore.name : 'Choose a store...'}</Text>
              <Image
                source={require('../../assets/images/store-selector-icon.svg')}
                style={styles.storeIcon}
                contentFit="contain"
              />
            </View>
          </Pressable>
        </View>
        <View style={styles.content} />
        {showStoreHint && !hasStore ? (
          <Pressable
            style={styles.storeHint}
            accessibilityLiveRegion="polite"
            accessibilityRole="button"
            accessibilityLabel={`${STORE_HINT} Choose a store`}
            testID="store-required-hint"
            onPress={openStorePicker}>
            <SymbolView name={{ ios: 'storefront', android: 'storefront', web: 'storefront' }} size={22} tintColor={colors.text} />
            <Text style={styles.storeHintText}>{STORE_HINT}</Text>
            <Text style={styles.storeHintAction}>Choose</Text>
          </Pressable>
        ) : null}
        <AppNavigation current="Home" onStoreRequired={explainStoreRequired} />
      </View>
    </SafeAreaView>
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
  content: {
    flex: 1,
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 24,
    paddingTop: 20,
  },
  logo: {
    width: 46,
    height: 46,
  },
  storeSelector: {
    flex: 1,
    minHeight: 46,
    justifyContent: 'center',
  },
  storeSelectorBackground: {
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: colors.placeholder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  storeText: {
    color: colors.text,
    fontSize: 14,
    flexShrink: 1,
    marginRight: 'auto',
  },
  storeIcon: {
    width: 20,
    height: 20,
    marginLeft: 12,
  },
  storeHint: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.placeholder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  storeHintText: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
  },
  storeHintAction: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
});
