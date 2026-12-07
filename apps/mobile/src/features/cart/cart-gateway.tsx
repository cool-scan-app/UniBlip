/**
 * Shopping cart state (#28-#31) and the scanner -> cart handoff (#25).
 *
 * Rules (#30):
 *  - Every item belongs to the store it was scanned in. Each store has its own
 *    cart; switching stores shows that store's cart, and switching back
 *    restores the previous one. Products from different stores are never mixed.
 *  - Scanning a product that is already in the cart adds 1 to its quantity.
 *  - Quantities are whole numbers ≥ 1; "−" stops at 1, "Remove" deletes the row.
 *
 * A scan goes through the `CartBackend` (`cart-backend.ts`): with the real API
 * that is `POST /stores/:storeId/cart/items`, which looks the barcode up and
 * adds it to the session's server cart in one request. The list shown in the
 * app is still kept on the device: "−", "Remove" and "Clear cart" have no
 * server endpoint yet, so the local quantity is increased by one per scan
 * rather than replaced by the server's quantity.
 *
 * The scanner only uses `gateway.scanBarcode`, the cart screen only uses `useCart()`.
 */
import { createContext, use, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { parseProduct, ProductLookupError, type ScannedProduct } from '@/features/barcode-scanning/product-catalog';
import { isValidStore, useActiveStore } from '@/features/store-selection/active-store';

import type { CartBackend, CartScanRequest } from './cart-backend';

export type CartGatewayScanResult = { status: 'added'; product: ScannedProduct } | { status: 'not-found' };

export interface CartGateway {
  /**
   * Adds one unit of the product with this barcode to the selected store's cart.
   * Rejects with `CartAddError` when the cart refused the scan before anything
   * was sent, or `ProductLookupError` when the lookup/addition failed.
   */
  scanBarcode(request: CartScanRequest): Promise<CartGatewayScanResult>;
}

export type CartItem = {
  product: ScannedProduct;
  quantity: number;
}

type CartContextValue = {
  gateway: CartGateway;
  items: CartItem[];
  /** Total units in the cart, for feedback such as "3 items in cart". */
  itemCount: number;
  changeQuantity: (productId: string, change: -1 | 1) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ backend, children }: { backend: CartBackend; children: ReactNode }) {
  const {activeStore} = useActiveStore();
  const storeId = isValidStore(activeStore) ? activeStore.id : null;
  const [itemsByProduct, setItemsByProduct] = useState<Record<string, CartItem>>({});
  const storeSession = useMemo(() => ({ storeId }), [storeId]);
  const currentStoreSession = useRef<typeof storeSession | null>(null);

  useLayoutEffect(() => {
    currentStoreSession.current = storeSession;

    return () => {
      currentStoreSession.current = null;
    };
  }, [storeSession]);

  const gateway = useMemo<CartGateway>(
    () => ({
      async scanBarcode({ storeId, barcode, signal }) {
        if (currentStoreSession.current !== storeSession) {
          throw new CartAddError('The selected store changed. Scan the product again.');
        }

        const selectedStoreId = storeSession.storeId;
        if (!selectedStoreId) {
          throw new CartAddError('Choose a store before adding products.');
        }

        if (storeId !== selectedStoreId) {
          throw new CartAddError('The selected store changed. Scan the product again.');
        }

        const result = await backend.scanProduct({ storeId, barcode, signal });
        if (result.status === 'not-found') return result;

        const validated = parseProduct(result.product);
        if (!validated || validated.storeId !== storeId || validated.barcode !== barcode) {
          throw new ProductLookupError('The store returned incomplete or mismatched product details.', 'bad-response');
        }

        const key = JSON.stringify([storeId, validated.id]);

        // Each accepted scan adds one unit to the existing row for this store and
        // product. Keyed by the scan's store, so a reply that arrives after the
        // customer switched stores still lands in the cart it was added to.
        setItemsByProduct((current) => ({
          ...current,
          [key]: {
            product: validated,
            quantity: (current[key]?.quantity ?? 0) + 1,
          },
        }));

        return { status: 'added', product: validated };
      },
    }),
    [storeSession, backend],
  );

  function changeQuantity(productId: string, change: -1 | 1) {
    if (!storeId) return;

    const key = JSON.stringify([storeId, productId]);

    setItemsByProduct((current) => {
      const item = current[key];
      if (!item) return current;

      const quantity = item.quantity + change;
      if (quantity < 1 || !Number.isSafeInteger(quantity)) return current;

      return {
        ...current,
        [key]: { ...item, quantity },
      };
    });
  }

  function removeItem(productId: string) {
    if (!storeId) return;

    const key = JSON.stringify([storeId, productId]);

    setItemsByProduct((current) => {
      if (!current[key]) return current;

      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function clearCart() {
    if (!storeId) return;

    setItemsByProduct((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([, item]) => item.product.storeId !== storeId),
      ),
    );
  }

  const items = Object.values(itemsByProduct).filter(
    ({product}) => product.storeId === storeId,
  );


  //const itemCount = Object.values(quantities).reduce((sum, n) => sum + n, 0);

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return <CartContext value={{ gateway, items, itemCount, changeQuantity, removeItem, clearCart }}>{children}</CartContext>;
}

export function useCart(): CartContextValue {
  const value = use(CartContext);
  if (!value) throw new Error('useCart must be used inside <CartProvider>');
  return value;
}

export class CartAddError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CartAddError';
  }
}
