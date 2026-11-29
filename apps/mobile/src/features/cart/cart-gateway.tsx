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
 * The cart lives in memory for the app session. A server-side cart
 * (`cart-server-endpoints` branch) can replace the internals later; the scanner
 * only uses `gateway.addScannedProduct`, the cart screen only uses `useCart()`.
 */
import { createContext, use, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { parseProduct, type ScannedProduct } from '@/features/barcode-scanning/product-catalog';
import { isValidStore, useActiveStore } from '@/features/store-selection/active-store';

export interface CartGateway {
  /** Adds one unit of a validated product. Rejects if the cart refused it. */
  addScannedProduct(product: ScannedProduct): Promise<void>;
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

export function CartProvider({ children }: { children: ReactNode }) {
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
      async addScannedProduct(product) {
        if (currentStoreSession.current !== storeSession) {
          throw new CartAddError('The selected store changed. Scan the product again.');
        }

        const validated = parseProduct(product);
        if (!validated) {
          throw new CartAddError('The product details are incomplete or invalid.');
        }

        const selectedStoreId = storeSession.storeId;
        if (!selectedStoreId) {
          throw new CartAddError('Choose a store before adding products.');
        }

        if (validated.storeId !== selectedStoreId) {
          throw new CartAddError('This product is unavailable at the selected store.');
        }

        const key = JSON.stringify([selectedStoreId, validated.id]);

        // Each accepted scan adds one unit to the existing row for this store and product.
        setItemsByProduct((current) => ({
          ...current,
          [key]: {
            product: validated,
            quantity: (current[key]?.quantity ?? 0) + 1,
          },
        }));
      },
    }),
    [storeSession],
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
