import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';

import CartRoute from '@/app/cart';
import CheckoutRoute from '@/app/checkout';
import type { ScannedProduct } from '@/features/barcode-scanning/product-catalog';
import { CartProvider, useCart } from '@/features/cart/cart-gateway';
import { ActiveStoreProvider, type Store } from '@/features/store-selection/active-store';
import { formatPrice } from '@/utils/money';

import { BottomNavigation } from '../bottom-navigation';

jest.mock('expo-router', () => ({
  router: { dismissTo: jest.fn(), navigate: jest.fn() },
}));

const store: Store = { id: 'store', name: 'Test Store' };
const milk: ScannedProduct = { id: 'milk', name: 'Milk 1 L', brand: 'Valio', barcode: '6408430000159', storeId: store.id, price_in_cents: 129 };
const soda: ScannedProduct = { ...milk, id: 'soda', name: 'Soda', barcode: '4006381333931', price_in_cents: null };

function FillCart({ products }: { products: ScannedProduct[] }) {
  const { gateway } = useCart();
  useEffect(() => {
    products.forEach((product) => void gateway.addScannedProduct(product));
  }, [gateway, products]);
  return null;
}

async function show(children: ReactNode, { products = [], activeStore = store }: { products?: ScannedProduct[]; activeStore?: Store | null } = {}) {
  await render(
    <ActiveStoreProvider initialStore={activeStore}>
      <CartProvider>
        {children}
        <FillCart products={products} />
      </CartProvider>
    </ActiveStoreProvider>,
  );
}

async function press(name: string) {
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name }));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('navigation bar', () => {
  it('pushes from Home and switches screens without stacking elsewhere', async () => {
    await show(<BottomNavigation current="Home" />);
    await press('Scan products');
    expect(router.navigate).toHaveBeenCalledWith('/scan');
    expect(router.dismissTo).not.toHaveBeenCalled();
    await screen.unmount();

    await show(<BottomNavigation current="Cart" />);
    await press('Open cart'); // already there: does nothing
    await press('Home');
    await press('Scan products');
    expect(jest.mocked(router.dismissTo).mock.calls).toEqual([['/'], ['/scan']]);
  });

  it('opens the scan screen, which explains that a store is needed, without a store', async () => {
    await show(<BottomNavigation current="Cart" />, { activeStore: null });
    await press('Scan products');
    expect(jest.mocked(router.dismissTo).mock.calls).toEqual([['/scan']]);
  });

  it('disables Me and Settings', async () => {
    await show(<BottomNavigation current="Home" />);
    expect(screen.getByRole('button', { name: 'Me, coming soon' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Settings, coming soon' })).toBeDisabled();
  });
});

describe('checkout', () => {
  const products = [milk, milk];
  const withUnpriced = [milk, soda];

  it('opens from a cart with items only', async () => {
    await show(<CartRoute />);
    expect(screen.queryByRole('button', { name: 'Checkout' })).toBeNull();
    await screen.unmount();

    await show(<CartRoute />, { products });
    await press('Checkout');
    expect(router.navigate).toHaveBeenCalledWith('/checkout');
  });

  it('shows the store, lines and total, with payment disabled', async () => {
    await show(<CheckoutRoute />, { products });
    expect(screen.getByText('Test Store')).toBeOnTheScreen();
    expect(screen.getByText(`2 × ${formatPrice(129)}`)).toBeOnTheScreen();
    expect(screen.getByText('Total')).toBeOnTheScreen();
    expect(screen.getByText('Valio Milk 1 L')).toBeOnTheScreen();
    expect(screen.getAllByText(formatPrice(258)!)).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Pay, coming soon' })).toBeDisabled();
  });

  it('says when the total is incomplete', async () => {
    await show(<CheckoutRoute />, { products: withUnpriced });
    expect(screen.getByText('Priced items subtotal')).toBeOnTheScreen();
    expect(screen.getByText('Price unavailable')).toBeOnTheScreen();
  });

  it('sends an empty cart back to the cart screen', async () => {
    await show(<CheckoutRoute />);
    await press('Return to cart');
    expect(router.dismissTo).toHaveBeenCalledWith('/cart');
  });
});
