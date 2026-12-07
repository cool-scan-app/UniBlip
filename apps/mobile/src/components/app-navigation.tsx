/**
 * The navigation bar shown at the bottom of every screen.
 *
 * Home is always the bottom of the stack. From Home the other screens are
 * pushed; from anywhere else `dismissTo` goes back to the screen if it is
 * already open, or replaces the current one. Switching back and forth
 * therefore never piles up screens.
 */
import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import light from 'expo-symbols/androidWeights/light';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCart } from '@/features/cart/cart-gateway';
import { isValidStore, useActiveStore } from '@/features/store-selection/active-store';

const colors = {
  surface: '#FFFFFF',
  current: '#F1F5F9',
  text: '#203D5D',
  disabled: '#A3AAB3',
};

type Destination = '/' | '/scan' | '/cart';

type NavigationItem = {
  label: 'Home' | 'Me' | 'Scan' | 'Cart' | 'Settings';
  icon: SymbolViewProps['name'];
  accessibilityLabel?: string;
  /** Items without a destination aren't built yet: grayed out and not clickable. */
  href?: Destination;
};

const navigationItems: NavigationItem[] = [
  { label: 'Home', icon: { ios: 'house', android: 'home', web: 'home' }, accessibilityLabel: 'Go to Home', href: '/' },
  { label: 'Me', icon: { ios: 'person', android: 'person', web: 'person' } },
  {
    label: 'Scan',
    icon: { ios: 'barcode.viewfinder', android: 'barcode_scanner', web: 'barcode_scanner' },
    accessibilityLabel: 'Scan products',
    href: '/scan',
  },
  { label: 'Cart', icon: { ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' }, accessibilityLabel: 'Open cart', href: '/cart' },
  { label: 'Settings', icon: { ios: 'gearshape', android: 'settings', web: 'settings' } },
];

type Props = {
  /** The item for the screen the bar is on. Omit on screens that aren't in the bar. */
  current?: 'Home' | 'Scan' | 'Cart';
  /** Called when Scan is pressed without an active store (#20). Opens the store picker by default. */
  onStoreRequired?: () => void;
};

export function AppNavigation({ current, onStoreRequired = () => router.dismissTo('/store-picker') }: Props) {
  const { activeStore } = useActiveStore();
  const { itemCount } = useCart();

  const open = (href: Destination) => {
    if (href === '/scan' && !isValidStore(activeStore)) onStoreRequired();
    else if (current === 'Home') router.navigate(href);
    else router.dismissTo(href);
  };

  return (
    <View style={styles.navigation} accessibilityLabel="Main navigation">
      {navigationItems.map(({ label, icon, accessibilityLabel, href }) => {
        const isCurrent = label === current;
        const isScan = label === 'Scan';
        const color = href ? colors.text : colors.disabled;
        const cartCount = label === 'Cart' ? { text: `${itemCount} ${itemCount === 1 ? 'item' : 'items'}` } : undefined;

        const iconAndLabel = (
          <>
            <View>
              <SymbolView name={icon} size={isScan ? 50 : 28} weight={{ ios: 'light', android: light }} tintColor={color} />
              {label === 'Cart' && itemCount > 0 ? (
                <View style={styles.badge} testID="cart-badge">
                  <Text style={styles.badgeText}>{itemCount > 99 ? '99+' : itemCount}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, { color }]}>{label}</Text>
          </>
        );
        const content = isScan ? (
          <View style={[styles.scanItem, isCurrent && styles.currentScanItem]}>{iconAndLabel}</View>
        ) : (
          iconAndLabel
        );

        if (isCurrent) {
          return (
            <View
              key={label}
              accessible
              accessibilityLabel={`${label}, current screen`}
              accessibilityValue={cartCount}
              style={[styles.item, !isScan && styles.currentItem]}>
              {content}
            </View>
          );
        }
        if (!href) {
          return (
            <Pressable
              key={label}
              disabled
              accessibilityRole="button"
              accessibilityLabel={`${label}, coming soon`}
              accessibilityState={{ disabled: true }}
              aria-disabled
              style={styles.item}>
              {content}
            </Pressable>
          );
        }
        return (
          <Pressable
            key={label}
            onPress={() => open(href)}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityValue={cartCount}
            style={styles.item}>
            {content}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  navigation: {
    // Room for the raised Scan button, so it never covers the screen's content.
    marginTop: 28,
    marginHorizontal: 16,
    marginBottom: 12,
    minHeight: 68,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  item: {
    flex: 1,
    minWidth: 48,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  currentItem: {
    backgroundColor: colors.current,
    borderRadius: 14,
  },
  scanItem: {
    position: 'absolute',
    top: -28,
    width: 90,
    height: 90,
    borderRadius: 50,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  currentScanItem: {
    backgroundColor: colors.current,
  },
  badge: {
    position: 'absolute',
    top: -6,
    left: 16,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: colors.surface,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    textAlign: 'center',
    includeFontPadding: false,
  },
  label: {
    fontSize: 12,
  },
});
