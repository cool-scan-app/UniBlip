import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, renderHook } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Pressable, Text, } from 'react-native';
import type { ReactNode } from 'react';
import { ScanFeedback } from '@/features/barcode-scanning/components/scan-feedback';

import { calculateCartSummary } from '@/features/cart/cart-summary';
import CartRoute from '@/app/cart';
import HomeScreen from '@/app/index';
import {
  ProductLookupError,
  type ScannedProduct,
} from '@/features/barcode-scanning/product-catalog';
import { useBarcodeScanner } from '@/features/barcode-scanning/use-barcode-scanner';
import { CartUpdateError, createLocalCartBackend, type CartBackend } from '@/features/cart/cart-backend';
import { CartAddError, CartProvider, useCart, type CartGateway } from '@/features/cart/cart-gateway';
import {
  ActiveStoreProvider,
  useActiveStore,
  type Store,
} from '@/features/store-selection/active-store';

jest.mock('expo-router', () => ({
  router: {
    navigate: jest.fn(),
    push: jest.fn(),
  },
}));

const store: Store = {
  id: 'test-store',
  name: 'Test Store',
  latitude: 0,
  longitude: 0,
};

const milk: ScannedProduct = {
  id: 'milk',
  name: 'Milk 1 L',
  barcode: '6408430000159',
  storeId: store.id,
  brand: 'Valio',
  price_in_cents: 129,
};

const euro = (amount: number) =>
  `${new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)} €`;

const unknownBarcode = '4006381333931';
const failingBarcode = '5901234123457';

const chocolate: ScannedProduct = {
  ...milk,
  id: 'chocolate',
  name: 'Chocolate bar',
  barcode: '4006381333931',
};

/** A device-only cart whose catalog sells `products` in every store. */
function backendFor(products: ScannedProduct[]): CartBackend {
  return createLocalCartBackend({
    async lookup({ storeId, barcode }) {
      if (barcode === failingBarcode) {
        throw new Error('Catalog unavailable');
      }

      const product = products.find((p) => p.barcode === barcode);
      return product ? { status: 'found', product: { ...product, storeId } } : { status: 'not-found' };
    },
  });
}

const milkBackend = backendFor([milk]);

/** Quantity changes and removals that always succeed, as in the device-only cart. */
const localCartUpdates = backendFor([]);

/** Scans `product` the way the scanner does: by barcode, in the product's store. */
function scan(gateway: CartGateway, product: ScannedProduct) {
  return gateway.scanBarcode({ storeId: product.storeId, barcode: product.barcode });
}

function RetryScanner() {
  const { items, itemCount, gateway } = useCart();
  const scanner = useBarcodeScanner({ store, cart: gateway });

  return (
    <>
      {[milk, chocolate].map((product) => (
        <Pressable
          key={product.id}
          accessibilityRole="button"
          onPress={() => scanner.onBarcodeScanned?.({
            type: 'ean13',
            data: product.barcode,
          })}>
          <Text>{`Scan ${product.id}`}</Text>
        </Pressable>
      ))}

      <ScanFeedback
        state={scanner.state}
        storeName={store.name}
        itemCount={itemCount}
        onResume={() => scanner.resume({ intentional: true })}
        onRetry={scanner.retry}
        onClose={() => {}}
      />

      {items.map(({ product, quantity }) => (
        <Text key={product.id}>{`Cart: ${product.name} × ${quantity}`}</Text>
      ))}
    </>
  );
}

/** Milk always works; the first chocolate scan fails, the retry adds it or finds nothing. */
function retryBackend({ unavailableOnRetry }: { unavailableOnRetry: boolean }): CartBackend {
  let chocolateScans = 0;

  return {
    async scanProduct({ barcode }) {
      if (barcode === milk.barcode) return { status: 'added', product: milk };

      chocolateScans += 1;
      if (chocolateScans === 1) throw new ProductLookupError('Temporary cart failure', 'server');
      return unavailableOnRetry ? { status: 'not-found' } : { status: 'added', product: chocolate };
    },
    setQuantity: localCartUpdates.setQuantity,
    removeProduct: localCartUpdates.removeProduct,
  };
}

describe('#32 cart errors and recovery', () => {
  it('rejects invalid and wrong-store products without changing an existing item', async () => {
    const wrongStoreBarcode = '96385074';
    const backend: CartBackend = {
      scanProduct: jest.fn<CartBackend['scanProduct']>(async ({ barcode }) => {
        if (barcode === milk.barcode) return { status: 'added', product: milk };
        if (barcode === chocolate.barcode) return { status: 'added', product: { ...chocolate, name: ' ' } };
        return { status: 'added', product: { ...milk, barcode: wrongStoreBarcode, storeId: 'other-store' } };
      }),
      setQuantity: localCartUpdates.setQuantity,
      removeProduct: localCartUpdates.removeProduct,
    };

    function GatewayCheck() {
      const { gateway, items } = useCart();

      return (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              await scan(gateway, milk);

              await expect(scan(gateway, chocolate)).rejects.toThrow(ProductLookupError);

              await expect(
                gateway.scanBarcode({ storeId: store.id, barcode: wrongStoreBarcode }),
              ).rejects.toThrow('The store returned incomplete or mismatched product details.');

              // A scan for a store other than the selected one is never sent.
              await expect(
                gateway.scanBarcode({ storeId: 'other-store', barcode: milk.barcode }),
              ).rejects.toThrow(CartAddError);
            }}>
            <Text>Check cart validation</Text>
          </Pressable>

          {items.map(({ product, quantity }) => (
            <Text key={product.id}>{`Cart: ${product.name} × ${quantity}`}</Text>
          ))}
        </>
      );
    }

    await render(
      <ActiveStoreProvider initialStore={store}>
        <CartProvider backend={backend}>
          <GatewayCheck />
        </CartProvider>
      </ActiveStoreProvider>,
    );

    await press('Check cart validation');

    expect(screen.getByText('Cart: Milk 1 L × 1')).toBeOnTheScreen();
    expect(backend.scanProduct).toHaveBeenCalledTimes(3);
  });

  it.each([
    { unavailableOnRetry: false, feedback: 'Added Chocolate bar' },
    { unavailableOnRetry: true, feedback: 'Product not found' },
  ])('shows "$feedback" after retry and preserves an unrelated item', async ({
    unavailableOnRetry,
    feedback,
  }) => {
    await render(
      <ActiveStoreProvider initialStore={store}>
        <CartProvider backend={retryBackend({ unavailableOnRetry })}>
          <RetryScanner />
        </CartProvider>
      </ActiveStoreProvider>,
    );

    await press('Scan milk');
    expect(screen.getByText('Added Milk 1 L')).toBeOnTheScreen();

    await press('Scan next');
    await press('Scan chocolate');

    expect(screen.getByText("Couldn't look up the product")).toBeOnTheScreen();
    expect(screen.getByText(/Nothing was added to your cart/)).toBeOnTheScreen();
    expect(screen.queryByText(/^Cart: Chocolate bar/)).toBeNull();

    await press('Try again');

    expect(screen.getByText(feedback)).toBeOnTheScreen();
    expect(screen.getByText('Cart: Milk 1 L × 1')).toBeOnTheScreen();

    if (unavailableOnRetry) {
      expect(screen.queryByText(/^Cart: Chocolate bar/)).toBeNull();
    } else {
      expect(screen.getByText('Cart: Chocolate bar × 1')).toBeOnTheScreen();
    }
  });
});

function ScannerControls() {
  const { gateway } = useCart();
  const scanner = useBarcodeScanner({ store, cart: gateway });

    return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => scanner.onBarcodeScanned?.({ type: 'ean13', data: milk.barcode })}>
        <Text>Scan milk</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => scanner.onBarcodeScanned?.({ type: 'ean13', data: unknownBarcode })}>
        <Text>Scan unknown product</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => scanner.onBarcodeScanned?.({ type: 'ean13', data: failingBarcode })}>
        <Text>Scan with catalog failure</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => scanner.onBarcodeScanned?.({ type: 'qr', data: 'unsupported' })}>
        <Text>Scan QR code</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => scanner.resume({ intentional: true })}>
        <Text>Scan next</Text>
      </Pressable>

      <Text>{scanner.state.status}</Text>
    </>
  );
}

function TestApp({ route, backend = milkBackend }: { route: 'home' | 'cart' | 'scan'; backend?: CartBackend }) {
  return (
    <ActiveStoreProvider initialStore={store}>
      <CartProvider backend={backend}>
        {route === 'home' && <HomeScreen />}
        {route === 'cart' && <CartRoute />}
        {route === 'scan' && <ScannerControls />}
      </CartProvider>
    </ActiveStoreProvider>
  );
}

async function press(name: string) {
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name }));
  });
}

function expectCartCount(count: number) {
  expect(screen.getByLabelText('Open cart').props.accessibilityValue).toEqual({
    text: `${count} ${count === 1 ? 'item' : 'items'}`,
  });
}

describe('#27 cart screen', () => {
  it('opens the cart from Home', async () => {
    await render(<TestApp route="home" />);

    await press('Open cart');

    expect(router.navigate).toHaveBeenCalledWith('/cart');
  });

  it('shows an empty cart and offers to start scanning', async () => {
    await render(<TestApp route="cart" />);

    expect(screen.getByRole('header', { name: 'My cart' })).toBeOnTheScreen();
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();

    await press('Start Scanning');

    expect(router.push).toHaveBeenCalledWith('/scan');
  });

  it('opens scanner guidance from an empty cart without a store', async () => {
    await render(
      <ActiveStoreProvider>
        <CartProvider>
          <CartRoute />
        </CartProvider>
      </ActiveStoreProvider>,
    );
    expect(screen.getByText('Choose a store before scanning.')).toBeOnTheScreen();
    await press('Start Scanning');
    expect(router.push).toHaveBeenCalledWith('/scan');
  });
});

describe('#28 barcode-to-cart integration', () => {
  it('shows scanned product details and keeps the quantity after leaving the cart', async () => {
    const app = await render(<TestApp route="scan" />);

    await press('Scan milk');
    expect(screen.getByText('added')).toBeOnTheScreen();

    await press('Scan next');
    await press('Scan milk');

    await app.rerender(<TestApp route="cart" />);

    expect(screen.getByText('Valio Milk 1 L')).toBeOnTheScreen();
    expect(screen.queryByText(`Barcode ${milk.barcode}`)).toBeNull();
    // Line total plus the unit price when there is more than one.
    expect(screen.getAllByText(euro(2.58))).toHaveLength(2);
    expect(screen.getByText(`2 × ${euro(1.29)}`)).toBeOnTheScreen();
    expect(screen.getByLabelText('Quantity 2')).toBeOnTheScreen();

    await app.rerender(<TestApp route="home" />);
    await app.rerender(<TestApp route="cart" />);

    expect(screen.getByLabelText('Quantity 2')).toBeOnTheScreen();
  });

  it.each([
    ['Scan unknown product', 'not-found'],
    ['Scan with catalog failure', 'lookup-failed'],
    ['Scan QR code', 'unsupported'],
  ])('leaves the existing cart intact after "%s"', async (button, status) => {
    const app = await render(<TestApp route="scan" />);

    await press('Scan milk');
    await press('Scan next');
    await press(button);

    expect(screen.getByText(status)).toBeOnTheScreen();

    await app.rerender(<TestApp route="cart" />);

    expect(screen.getByText('Valio Milk 1 L')).toBeOnTheScreen();
    expect(screen.getByLabelText('Quantity 1')).toBeOnTheScreen();
  });
});


describe('#29 cart quantity and removal', () => {
  async function openCartWithMilk() {
    const app = await render(<TestApp route="scan" />);
    await press('Scan milk');
    await app.rerender(<TestApp route="cart" />);
  }

  function expectSubtotal(amount: number) {
    const formatted = euro(amount);

    expect(screen.getByText('Total')).toBeOnTheScreen();
    expect(screen.getByTestId('cart-total')).toHaveTextContent(formatted);
  }

  it('updates the quantity, item count, and subtotal, and stops at one', async () => {
    await openCartWithMilk();

    const increase = `Increase quantity of ${milk.name}`;
    const decrease = `Decrease quantity of ${milk.name}`;

    expect(screen.getByLabelText('Quantity 1')).toBeOnTheScreen();
    expectSubtotal(1.29);

    await press(increase);

    expect(screen.getByLabelText('Quantity 2')).toBeOnTheScreen();
    expectCartCount(2);
    expectSubtotal(2.58);

    await press(decrease);

    expect(screen.getByLabelText('Quantity 1')).toBeOnTheScreen();
    expectCartCount(1);
    expectSubtotal(1.29);
    expect(screen.getByRole('button', { name: decrease })).toBeDisabled();
  });

  it('shows the empty state after removing the final item', async () => {
    await openCartWithMilk();

    await press(`Remove ${milk.name}`);

    expect(screen.queryByText('Valio Milk 1 L')).toBeNull();
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Clear cart' })).toBeNull();
  });

  it('keeps the cart on cancel and empties it after confirmation', async () => {
    await openCartWithMilk();
    await press(`Increase quantity of ${milk.name}`);

    await press('Clear cart');

    expect(screen.getByText('Remove all items from this cart?')).toBeOnTheScreen();
    expect(screen.getByLabelText('Quantity 2')).toBeOnTheScreen();

    await press('Cancel');

    expect(screen.queryByText('Remove all items from this cart?')).toBeNull();
    expect(screen.getByLabelText('Quantity 2')).toBeOnTheScreen();
    expectSubtotal(2.58);

    await press('Clear cart');
    await press('Remove all items');

    expect(screen.queryByText('Valio Milk 1 L')).toBeNull();
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
    expect(screen.queryByText('Total')).toBeNull();
  });
});


describe('cart changes are saved through the backend', () => {
  /** The milk backend, with quantity changes and removals replaced by mocks. */
  function serverBackend(overrides: Partial<Pick<CartBackend, 'setQuantity' | 'removeProduct'>>) {
    const backend = {
      scanProduct: milkBackend.scanProduct,
      setQuantity: jest.fn<CartBackend['setQuantity']>(async ({ quantity }) => ({ status: 'updated', quantity })),
      removeProduct: jest.fn<CartBackend['removeProduct']>(async () => ({ status: 'removed' })),
    };
    if (overrides.setQuantity) backend.setQuantity.mockImplementation(overrides.setQuantity);
    if (overrides.removeProduct) backend.removeProduct.mockImplementation(overrides.removeProduct);
    return backend;
  }

  async function openCartWithMilk(backend: CartBackend) {
    const app = await render(<TestApp route="scan" backend={backend} />);
    await press('Scan milk');
    await app.rerender(<TestApp route="cart" backend={backend} />);
  }

  it('sends the new quantity, and merges taps made while a request is in flight', async () => {
    let finishFirst: (quantity: number) => void = () => {};
    const backend = serverBackend({});
    backend.setQuantity.mockImplementationOnce(
      () => new Promise((resolve) => (finishFirst = (quantity) => resolve({ status: 'updated', quantity }))),
    );
    await openCartWithMilk(backend);

    const increase = `Increase quantity of ${milk.name}`;
    await press(increase);
    await press(increase);
    await press(increase);

    expect(screen.getByLabelText('Quantity 4')).toBeOnTheScreen();
    expect(backend.setQuantity).toHaveBeenCalledTimes(1);
    expect(backend.setQuantity).toHaveBeenLastCalledWith(
      expect.objectContaining({ storeId: store.id, productId: milk.id, quantity: 2 }),
    );

    await act(async () => finishFirst(2));

    expect(backend.setQuantity).toHaveBeenCalledTimes(2);
    expect(backend.setQuantity).toHaveBeenLastCalledWith(expect.objectContaining({ quantity: 4 }));
    expect(screen.getByLabelText('Quantity 4')).toBeOnTheScreen();
  });

  it('shows the quantity the backend saved', async () => {
    const backend = serverBackend({ setQuantity: async () => ({ status: 'updated', quantity: 5 }) });
    await openCartWithMilk(backend);

    await press(`Increase quantity of ${milk.name}`);

    expect(screen.getByLabelText('Quantity 5')).toBeOnTheScreen();
  });

  it('puts back the saved quantity and shows an error when a change fails', async () => {
    const backend = serverBackend({
      setQuantity: async () => {
        throw new CartUpdateError('Could not reach the cart service.', 'network');
      },
    });
    await openCartWithMilk(backend);

    await press(`Increase quantity of ${milk.name}`);

    expect(screen.getByLabelText('Quantity 1')).toBeOnTheScreen();
    expect(screen.getByText('Could not reach the cart service.')).toBeOnTheScreen();

    await press('Dismiss error');

    expect(screen.queryByText('Could not reach the cart service.')).toBeNull();
  });

  it('drops the row when the backend no longer has the product', async () => {
    const backend = serverBackend({ setQuantity: async () => ({ status: 'not-found' }) });
    await openCartWithMilk(backend);

    await press(`Increase quantity of ${milk.name}`);

    expect(screen.queryByText(milk.name)).toBeNull();
    expect(screen.getByText('That product is no longer in your cart.')).toBeOnTheScreen();
  });

  it('removes the product through the backend', async () => {
    const backend = serverBackend({});
    await openCartWithMilk(backend);

    await press(`Remove ${milk.name}`);

    expect(backend.removeProduct).toHaveBeenCalledWith({ storeId: store.id, productId: milk.id });
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
  });

  it('treats a product that is already gone as removed', async () => {
    const backend = serverBackend({ removeProduct: async () => ({ status: 'not-found' }) });
    await openCartWithMilk(backend);

    await press(`Remove ${milk.name}`);

    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('puts the product back and shows an error when removing fails', async () => {
    const backend = serverBackend({
      removeProduct: async () => {
        throw new CartUpdateError('The cart service returned an error (500).', 'server');
      },
    });
    await openCartWithMilk(backend);
    await press(`Increase quantity of ${milk.name}`);

    await press(`Remove ${milk.name}`);

    expect(screen.getByText(milk.name)).toBeOnTheScreen();
    expect(screen.getByLabelText('Quantity 2')).toBeOnTheScreen();
    expect(screen.getByText('The cart service returned an error (500).')).toBeOnTheScreen();
  });

  it('removes every product through the backend when the cart is cleared', async () => {
    const backend = serverBackend({});
    await openCartWithMilk(backend);

    await press('Clear cart');
    await press('Remove all items');

    expect(backend.removeProduct).toHaveBeenCalledTimes(1);
    expect(backend.removeProduct).toHaveBeenCalledWith({ storeId: store.id, productId: milk.id });
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
  });
});

describe('#30 store-scoped cart', () => {
  const secondStore: Store = {
    ...store,
    id: 'store-2',
    name: 'Second Store',
  };

  const secondStoreMilk: ScannedProduct = {
    ...milk,
    storeId: secondStore.id,
  };

  function CartTestProviders({ children }: { children: ReactNode }) {
    return (
      <ActiveStoreProvider initialStore={store}>
        <CartProvider backend={milkBackend}>{children}</CartProvider>
      </ActiveStoreProvider>
    );
  }

  async function setupCart() {
    return renderHook(
      () => {
        const cart = useCart();
        const { setActiveStore } = useActiveStore();

        return { cart, setActiveStore };
      },
      { wrapper: CartTestProviders },
    );
  }

  it('merges repeated additions within a store and restores each store’s own cart', async () => {
    const { result } = await setupCart();

    await act(async () => {
      await scan(result.current.cart.gateway, milk);
      await scan(result.current.cart.gateway, milk);
    });

    expect(result.current.cart.items).toMatchObject([
      { product: { id: milk.id, storeId: store.id }, quantity: 2 },
    ]);
    expect(result.current.cart.itemCount).toBe(2);

    await act(() => {
      result.current.setActiveStore(secondStore);
    });

    expect(result.current.cart.items).toEqual([]);
    expect(result.current.cart.itemCount).toBe(0);

    await act(async () => {
      await expect(
        scan(result.current.cart.gateway, milk),
      ).rejects.toThrow(CartAddError);

      await scan(result.current.cart.gateway, secondStoreMilk);
    });

    expect(result.current.cart.items).toMatchObject([
      { product: { id: milk.id, storeId: secondStore.id }, quantity: 1 },
    ]);
    expect(result.current.cart.itemCount).toBe(1);

    await act(() => {
      result.current.setActiveStore(store);
    });

    expect(result.current.cart.items).toMatchObject([
      { product: { id: milk.id, storeId: store.id }, quantity: 2 },
    ]);
    expect(result.current.cart.itemCount).toBe(2);
  });

  it('rejects an old scanner gateway even after returning to its store', async () => {
    const { result } = await setupCart();
    const oldGateway = result.current.cart.gateway;

    await act(() => {
      result.current.setActiveStore(secondStore);
    });

    await act(() => {
      result.current.setActiveStore(store);
    });

    await act(async () => {
      await expect(scan(oldGateway, milk)).rejects.toThrow(
        'The selected store changed. Scan the product again.',
      );
    });

    expect(result.current.cart.items).toEqual([]);

    await act(async () => {
      await scan(result.current.cart.gateway, milk);
    });

    expect(result.current.cart.itemCount).toBe(1);
  });
});


describe('#31 cart summary display', () => {
  it('shows the count and subtotal after a scan, then zero items after removal', async () => {
    const app = await render(<TestApp route="scan" />);

    await press('Scan milk');
    await app.rerender(<TestApp route="cart" />);

    const subtotal = euro(1.29);

    expectCartCount(1);
    expect(screen.getByText('Discounts')).toBeOnTheScreen();
    expect(screen.getByText('-')).toBeOnTheScreen();
    expect(screen.getByText('Total')).toBeOnTheScreen();
    expect(screen.getByTestId('cart-total')).toHaveTextContent(subtotal);
    expect(screen.getByRole('button', { name: 'Checkout' })).toBeEnabled();

    await press(`Remove ${milk.name}`);

    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
    expectCartCount(0);
    expect(screen.queryByText('Total')).toBeNull();
  });
});



describe('#26 multi-item cart and Checkout readiness', () => {
  const bar: ScannedProduct = {
    ...chocolate,
    price_in_cents: 249,
  };
  const milkAndBarBackend = backendFor([milk, bar]);

  function CartWithProviders({ children }: { children: ReactNode }) {
    return (
      <ActiveStoreProvider initialStore={store}>
        <CartProvider backend={milkAndBarBackend}>
          {children}
          <CartRoute />
        </CartProvider>
      </ActiveStoreProvider>
    );
  }

  function expectDisplayedTotals(itemCount: number, amount: number) {
    const subtotal = euro(amount);

    expectCartCount(itemCount);
    expect(screen.getByText('Total')).toBeOnTheScreen();
    expect(screen.getByTestId('cart-total')).toHaveTextContent(subtotal);
  }

  it('shows a placeholder image for each product in the cart', async () => {
    const { result } = await renderHook(() => useCart(), {
      wrapper: CartWithProviders,
    });

    expect(screen.queryAllByTestId('cart-product-image')).toHaveLength(0);
    await act(async () => {
      await result.current.gateway.addScannedProduct(milk);
      await result.current.gateway.addScannedProduct({ ...chocolate, brand: null });
    });
    expect(screen.getAllByTestId('cart-product-image')).toHaveLength(2);
    expect(screen.getByText('Chocolate bar')).toBeOnTheScreen();
    await press(`Remove ${milk.name}`);
    expect(screen.getAllByTestId('cart-product-image')).toHaveLength(1);
  });

  it('labels the total as a subtotal when an item has no price', async () => {
    const { result } = await renderHook(() => useCart(), {
      wrapper: CartWithProviders,
    });
    await act(async () => {
      await result.current.gateway.addScannedProduct(milk);
      await result.current.gateway.addScannedProduct({ ...chocolate, price_in_cents: null });
    });
    expect(screen.getByText('Priced items subtotal')).toBeOnTheScreen();
    expect(screen.getByText("Some items have no price, so they aren't included.")).toBeOnTheScreen();
    expect(screen.queryByText('Total')).toBeNull();
  });

  it('exposes the current product lines, quantities, and subtotal through cart mutations', async () => {
    const { result } = await renderHook(() => useCart(), {
      wrapper: CartWithProviders,
    });

    expect(result.current.items).toEqual([]);
    expect(result.current.itemCount).toBe(0);
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
    expectCartCount(0);

    await act(async () => {
      await scan(result.current.gateway, milk);
      await scan(result.current.gateway, bar);
    });

    expect(result.current.items).toEqual([
      { product: milk, quantity: 1 },
      { product: bar, quantity: 1 },
    ]);
    expect(result.current.itemCount).toBe(2);
    expectDisplayedTotals(2, 3.78);

    await press(`Increase quantity of ${milk.name}`);

    expect(result.current.items).toEqual([
      { product: milk, quantity: 2 },
      { product: bar, quantity: 1 },
    ]);
    expect(result.current.itemCount).toBe(3);
    expect(calculateCartSummary(result.current.items)).toEqual({
      itemCount: 3,
      subtotalInCents: 507,
      hasUnpricedItems: false,
    });
    expectDisplayedTotals(3, 5.07);

    await press(`Remove ${bar.name}`);

    expect(screen.queryByText(`Valio ${bar.name}`)).toBeNull();
    expect(result.current.items).toEqual([{ product: milk, quantity: 2 }]);
    expect(result.current.itemCount).toBe(2);
    expectDisplayedTotals(2, 2.58);

    // Restore a second row so clearing exercises a multi-item cart.
    await act(async () => {
      await scan(result.current.gateway, bar);
    });
    expect(result.current.items).toHaveLength(2);

    await press('Clear cart');
    await press('Remove all items');

    expect(result.current.items).toEqual([]);
    expect(result.current.itemCount).toBe(0);
    expect(calculateCartSummary(result.current.items)).toEqual({
      itemCount: 0,
      subtotalInCents: 0,
      hasUnpricedItems: false,
    });
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
    expectCartCount(0);
    expect(screen.queryByText('Total')).toBeNull();
  });
});