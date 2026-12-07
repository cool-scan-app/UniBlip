import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import light from 'expo-symbols/androidWeights/light';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCart } from '@/features/cart/cart-gateway';

type Tab = 'Home' | 'Me' | 'Scan' | 'Cart' | 'Settings';
type IconName = SymbolViewProps['name'];

const items: { label: Tab; icon: IconName }[] = [
  { label: 'Home', icon: { ios: 'house', android: 'home', web: 'home' } },
  { label: 'Me', icon: { ios: 'person', android: 'person', web: 'person' } },
  { label: 'Scan', icon: { ios: 'barcode.viewfinder', android: 'barcode_scanner', web: 'barcode_scanner' } },
  { label: 'Cart', icon: { ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' } },
  { label: 'Settings', icon: { ios: 'gearshape', android: 'settings', web: 'settings' } },
];

export function BottomNavigation({ current }: { current?: Tab }) {
  const { itemCount } = useCart();

  return (
    <View style={styles.navigation} accessibilityLabel="Main navigation">
      {items.map(({ label, icon }) => {
        const selected = label === current;
        const disabled = label === 'Me' || label === 'Settings';
        const onPress = () => {
          if (selected) return;
          if (label === 'Home') router.navigate('/');
          if (label === 'Scan') router.push('/scan');
          if (label === 'Cart') router.navigate('/cart');
        };
        return (
          <Pressable
            key={label}
            onPress={onPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={disabled ? `${label}, coming soon` : label === 'Scan' ? 'Scan products' : label === 'Cart' ? 'Open cart' : 'Home'}
            accessibilityState={{ disabled, selected }}
            accessibilityValue={label === 'Cart' ? { text: `${itemCount} ${itemCount === 1 ? 'item' : 'items'}` } : undefined}
            style={styles.item}>
            <View style={[styles.content, selected && styles.selected, label === 'Scan' && styles.scan, selected && label === 'Scan' && styles.selectedScan]}>
              <SymbolView name={icon} size={label === 'Scan' ? 50 : 28} weight={{ ios: 'light', android: light }} tintColor="#203D5D" />
              <Text style={styles.label}>{label}</Text>
            </View>
            {label === 'Cart' && itemCount > 0 ? (
              <View style={styles.badge} testID="cart-badge">
                <Text style={styles.badgeText}>{itemCount > 99 ? '99+' : itemCount}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  navigation: {
    width: '92%',
    maxWidth: 552,
    alignSelf: 'center',
    marginBottom: 12,
    minHeight: 68,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
  },
  item: { flex: 1, minWidth: 48, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  content: { minWidth: 52, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 },
  selected: { backgroundColor: '#F1F5F9', borderRadius: 14 },
  scan: { position: 'absolute', top: -28, width: 90, height: 90, borderRadius: 50, backgroundColor: '#FFFFFF', gap: 2 },
  selectedScan: { backgroundColor: '#F1F5F9' },
  label: { color: '#203D5D', fontSize: 12 },
  badge: { position: 'absolute', top: 2, right: '22%', minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: '#203D5D', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
});
