/**
 * Checkout (#7): review the order before paying. Payment isn't built yet, so
 * the Pay button is grayed out. Nothing here changes the cart.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNavigation } from '@/components/bottom-navigation';
import { useCart } from '@/features/cart/cart-gateway';
import { calculateCartSummary } from '@/features/cart/cart-summary';
import { formatStoreAddress, isValidStore, useActiveStore } from '@/features/store-selection/active-store';
import { formatPrice } from '@/utils/money';

export default function CheckoutRoute() {
  const { items } = useCart();
  const { activeStore } = useActiveStore();
  const { itemCount, subtotalInCents, hasUnpricedItems } = calculateCartSummary(items);
  const store = isValidStore(activeStore) ? activeStore : null;
  const address = store ? formatStoreAddress(store) : null;

  // Back to the cart, also when checkout was opened directly (web reload).
  const backToCart = () => router.dismissTo('/cart');

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.page}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to cart" onPress={backToCart} style={styles.backButton}>
            <Text style={styles.backIcon}>‹</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>
            Checkout
          </Text>
        </View>

        {items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Your cart is empty</Text>
            <Text style={styles.caption}>Add products before checking out.</Text>
            <Pressable accessibilityRole="button" onPress={backToCart} style={[styles.primaryButton, styles.emptyButton]}>
              <Text style={styles.primaryLabel}>Return to cart</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <FlatList
              data={items}
              keyExtractor={({ product }) => product.id}
              style={styles.scroll}
              contentContainerStyle={styles.list}
              ListHeaderComponent={
                store ? (
                  <View style={styles.card}>
                    <Text style={styles.caption}>Store</Text>
                    <Text style={styles.strong}>{store.name}</Text>
                    {address ? <Text style={styles.caption}>{address}</Text> : null}
                  </View>
                ) : undefined
              }
              renderItem={({ item: { product, quantity } }) => (
                <View style={[styles.card, styles.row]}>
                  <Image
                    source={require('../../assets/images/product-placeholder.svg')}
                    style={styles.productImage}
                    contentFit="contain"
                    accessible={false}
                  />
                  <View style={styles.product}>
                    <Text style={styles.strong}>{product.brand ? `${product.brand} ${product.name}` : product.name}</Text>
                    <Text style={styles.caption}>
                      {product.price_in_cents === null ? `Quantity ${quantity}` : `${quantity} × ${formatPrice(product.price_in_cents)}`}
                    </Text>
                  </View>
                  <Text style={styles.price}>
                    {formatPrice(product.price_in_cents === null ? null : product.price_in_cents * quantity) ?? 'Price unavailable'}
                  </Text>
                </View>
              )}
            />

            <View style={[styles.card, styles.summary]}>
              <View style={styles.row}>
                <View style={styles.product}>
                  <Text style={styles.totalLabel}>{hasUnpricedItems ? 'Priced items subtotal' : 'Total'}</Text>
                  <Text style={styles.caption}>
                    {itemCount} {itemCount === 1 ? 'item' : 'items'}
                  </Text>
                </View>
                <Text style={styles.total}>{formatPrice(subtotalInCents)}</Text>
              </View>
              {hasUnpricedItems ? (
                <Text style={styles.caption}>Some items have no price, so they aren&apos;t included.</Text>
              ) : null}
              <Pressable
                disabled
                accessibilityRole="button"
                accessibilityLabel="Pay, coming soon"
                accessibilityState={{ disabled: true }}
                aria-disabled
                style={[styles.primaryButton, styles.disabledButton]}>
                <Text style={[styles.primaryLabel, styles.disabledLabel]}>Pay</Text>
              </Pressable>
              <Text style={[styles.caption, styles.centered]}>Payment isn&apos;t available yet.</Text>
            </View>
          </>
        )}
        <BottomNavigation />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },
  page: {
    flex: 1,
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  header: {
    minHeight: 104,
    paddingHorizontal: 64,
    paddingVertical: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButton: {
    position: 'absolute',
    left: 16,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backIcon: {
    color: '#1E3A5F',
    fontSize: 36,
  },
  title: {
    color: '#111827',
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  scroll: {
    flex: 1,
  },
  list: {
    gap: 12,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
  },
  card: {
    padding: 16,
    gap: 4,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  productImage: {
    width: 56,
    height: 56,
    borderRadius: 12,
  },
  product: {
    flex: 1,
    gap: 4,
  },
  strong: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '700',
  },
  caption: {
    color: '#4A6380',
    fontSize: 13,
  },
  centered: {
    textAlign: 'center',
  },
  price: {
    maxWidth: '40%',
    color: '#111827',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'right',
  },
  summary: {
    marginHorizontal: 24,
    gap: 12,
    borderRadius: 20,
  },
  totalLabel: {
    color: '#3A506B',
    fontSize: 16,
    fontWeight: '800',
  },
  total: {
    color: '#3A506B',
    fontSize: 20,
    fontWeight: '800',
  },
  primaryButton: {
    minHeight: 48,
    padding: 12,
    borderRadius: 20,
    backgroundColor: '#3A506B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryLabel: {
    color: '#FFFFFF',
    fontSize: 20,
    textAlign: 'center',
  },
  disabledButton: {
    backgroundColor: '#E5E7EB',
  },
  disabledLabel: {
    color: '#8A929C',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    color: '#111827',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyButton: {
    alignSelf: 'stretch',
    marginTop: 24,
  },
});
