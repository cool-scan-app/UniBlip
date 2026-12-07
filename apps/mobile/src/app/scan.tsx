import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNavigation } from '@/components/bottom-navigation';
import { BarcodeScannerScreen } from '@/features/barcode-scanning/components/barcode-scanner-screen';
import { isValidStore, useActiveStore } from '@/features/store-selection/active-store';

export default function ScanRoute() {
  const { activeStore } = useActiveStore();
  if (!isValidStore(activeStore)) {
    return (
      <SafeAreaView style={styles.page}>
        <StatusBar style="light" />
        <Text style={styles.prompt}>Scan the product barcode</Text>
        <View style={styles.message}>
          <View style={styles.icon} />
          <Text style={styles.title} accessibilityRole="header">Select a Store First</Text>
          <Text style={styles.description}>Select a store before scanning so we can find products in the right catalog.</Text>
          <Pressable onPress={() => router.push('/store-picker')} accessibilityRole="button" style={styles.button}>
            <Text style={styles.buttonText}>Choose a store</Text>
          </Pressable>
        </View>
        <BottomNavigation current="Scan" />
      </SafeAreaView>
    );
  }

  // Keyed by store: a different store always starts a fresh scan session.
  return <BarcodeScannerScreen key={activeStore.id} store={activeStore} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  prompt: { alignSelf: 'center', marginTop: 16, paddingHorizontal: 16, paddingVertical: 6, overflow: 'hidden', borderRadius: 20, backgroundColor: '#333333', color: '#FFFFFF', fontSize: 12 },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  icon: { width: 80, height: 80, borderRadius: 16, backgroundColor: '#3A506B' },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '700', textAlign: 'center' },
  description: { color: '#FFFFFF', fontSize: 15, textAlign: 'center', maxWidth: 280 },
  button: { marginTop: 8, paddingHorizontal: 24, minHeight: 48, borderRadius: 20, backgroundColor: '#3A506B', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontWeight: '600' },
});
