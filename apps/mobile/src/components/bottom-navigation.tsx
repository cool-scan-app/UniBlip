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

/**
 * The navigation bar at the bottom of every screen.
 *
 * Home is always the bottom of the stack. From Home the other screens are
 * pushed; from anywhere else `dismissTo` goes back to the screen if it is
 * already open, or replaces the current one. Switching back and forth
 * therefore never piles up screens (or cameras).
 */
export function BottomNavigation({ current }: { current?: Tab }) {
  const { itemCount } = useCart();

  return (
    <View style={styles.navigation} accessibilityLabel="Main navigation">
      {items.map(({ label, icon }) => {
        const selected = label === current;
        // Not built yet: grayed out and not clickable.
        const disabled = label === 'Me' || label === 'Settings';
        const color = disabled ? '#A3AAB3' : '#203D5D';
        const onPress = () => {
          if (selected) return;
          const href = label === 'Scan' ? '/scan' : label === 'Cart' ? '/cart' : '/';
          if (current === 'Home') router.navigate(href);
          else router.dismissTo(href);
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
              <SymbolView name={icon} size={label === 'Scan' ? 50 : 28} weight={{ ios: 'light', android: light }} tintColor={color} />
              <Text style={[styles.label, { color }]}>{label}</Text>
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
    // Room for the raised Scan button, so it never covers the screen's content.
    marginTop: 28,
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
  label: { fontSize: 12 },
  badge: { position: 'absolute', top: 0, left: '50%', marginLeft: 2, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: '#203D5D', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 11, lineHeight: 14, fontWeight: '700', textAlign: 'center', includeFontPadding: false },
});
