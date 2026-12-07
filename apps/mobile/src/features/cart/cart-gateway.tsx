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
 * Every change goes through the `CartBackend` (`cart-backend.ts`). With the real API:
 *  - a scan is `POST /stores/:storeId/cart/items`, which looks the barcode up and
 *    adds it to the session's server cart; the row then shows the server's quantity.
 *  - "+" / "−" are `PUT /stores/:storeId/cart/items/:productId { quantity }`.
 *  - "Remove" and "Clear cart" are `DELETE /stores/:storeId/cart/items/:productId`.
 *
 * Changes are shown at once and sent afterwards. Each item has at most one PUT
 * in flight; taps made meanwhile are merged and the latest quantity is sent
 * when it returns, so the server never sees quantities out of order. A failed
 * change puts back the last quantity the server confirmed and sets `error`.
 *
 * The scanner only uses `gateway.scanBarcode`, the cart screen only uses `useCart()`.
 */
import { createContext, use, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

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
  /** Why the last quantity change or removal could not be saved, until the next one succeeds. */
  error: string | null;
  dismissError: () => void;
};

/** A quantity waiting to be saved; `controller` is set while its PUT is in flight. */
type PendingQuantity = { quantity: number; controller: AbortController | null };

function itemKey(storeId: string, productId: string) {
  return JSON.stringify([storeId, productId]);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ backend, children }: { backend: CartBackend; children: ReactNode }) {
  const {activeStore} = useActiveStore();
  const storeId = isValidStore(activeStore) ? activeStore.id : null;
  const [itemsByProduct, setItemsByProduct] = useState<Record<string, CartItem>>({});
  const [error, setError] = useState<string | null>(null);
  // The latest items, readable between renders so quick taps build on each other.
  const itemsRef = useRef(itemsByProduct);
  // Per item: the quantity still to be saved, and the last one the backend confirmed.
  const pending = useRef(new Map<string, PendingQuantity>());
  const confirmed = useRef(new Map<string, number>());
  const storeSession = useMemo(() => ({ storeId }), [storeId]);
  const currentStoreSession = useRef<typeof storeSession | null>(null);

  useLayoutEffect(() => {
    currentStoreSession.current = storeSession;

    return () => {
      currentStoreSession.current = null;
    };
  }, [storeSession]);

  useEffect(() => {
    const requests = pending.current;
    return () => {
      for (const entry of requests.values()) entry.controller?.abort();
      requests.clear();
    };
  }, []);

  function updateItems(update: (current: Record<string, CartItem>) => Record<string, CartItem>) {
    const next = update(itemsRef.current);
    if (next === itemsRef.current) return;
    itemsRef.current = next;
    setItemsByProduct(next);
  }

  function setItemQuantity(key: string, quantity: number) {
    updateItems((current) => (current[key] ? { ...current, [key]: { ...current[key], quantity } } : current));
  }

  function dropItem(key: string) {
    updateItems((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  /** Stops saving a quantity for this item; a PUT in flight is aborted and its answer ignored. */
  function cancelPendingQuantity(key: string) {
    pending.current.get(key)?.controller?.abort();
    pending.current.delete(key);
  }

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

        const key = itemKey(storeId, validated.id);

        // The row shows the cart's quantity after the scan: the server's when it
        // sends one, otherwise one more than before. Keyed by the scan's store, so
        // a reply that arrives after the customer switched stores still lands in
        // the cart it was added to.
        const quantity = result.quantity ?? (itemsRef.current[key]?.quantity ?? 0) + 1;
        confirmed.current.set(key, quantity);
        // A quantity still waiting to be saved was set before this scan, so the
        // scan's quantity replaces it.
        cancelPendingQuantity(key);
        updateItems((current) => ({ ...current, [key]: { product: validated, quantity } }));

        return { status: 'added', product: validated };
      },
    }),
    [storeSession, backend],
  );

  function changeQuantity(productId: string, change: -1 | 1) {
    if (!storeId) return;

    const key = itemKey(storeId, productId);
    const item = itemsRef.current[key];
    if (!item) return;

    const quantity = item.quantity + change;
    if (quantity < 1 || !Number.isSafeInteger(quantity)) return;

    setItemQuantity(key, quantity);

    const entry = pending.current.get(key);
    if (entry) {
      // A PUT is already on its way; this quantity is sent when it returns.
      entry.quantity = quantity;
      return;
    }
    if (!confirmed.current.has(key)) confirmed.current.set(key, item.quantity);
    pending.current.set(key, { quantity, controller: null });
    void saveQuantity(key, storeId, productId);
  }

  /** Sends the item's pending quantity until the backend has the latest one. */
  async function saveQuantity(key: string, storeId: string, productId: string) {
    for (;;) {
      const entry = pending.current.get(key);
      if (!entry) return;

      const quantity = entry.quantity;
      const controller = new AbortController();
      entry.controller = controller;

      try {
        const result = await backend.setQuantity({ storeId, productId, quantity, signal: controller.signal });
        // Removed, cleared or rescanned meanwhile: that change wins.
        if (pending.current.get(key) !== entry) return;

        if (result.status === 'not-found') {
          pending.current.delete(key);
          confirmed.current.delete(key);
          dropItem(key);
          setError('That product is no longer in your cart.');
          return;
        }

        confirmed.current.set(key, result.quantity);
        if (entry.quantity === quantity) {
          pending.current.delete(key);
          setItemQuantity(key, result.quantity);
          setError(null);
          return;
        }
        // More taps arrived while this PUT was in flight: send the newest quantity.
        entry.controller = null;
      } catch (reason) {
        if (pending.current.get(key) !== entry) return;

        pending.current.delete(key);
        const saved = confirmed.current.get(key);
        if (saved !== undefined) setItemQuantity(key, saved);
        setError(errorMessage(reason, 'The quantity could not be saved.'));
        return;
      }
    }
  }

  /** Takes the item off the list at once and puts it back if the backend refuses. */
  function removeKey(key: string, item: CartItem) {
    cancelPendingQuantity(key);
    dropItem(key);

    const { storeId, id: productId } = item.product;
    backend.removeProduct({ storeId, productId }).then(
      // `not-found` means it is already gone, which is what was asked for.
      () => {
        if (!itemsRef.current[key]) confirmed.current.delete(key);
        setError(null);
      },
      (reason: unknown) => {
        // Rescanned meanwhile: the new row is newer than this one.
        if (!itemsRef.current[key]) {
          const quantity = confirmed.current.get(key) ?? item.quantity;
          updateItems((current) => ({ ...current, [key]: { ...item, quantity } }));
        }
        setError(errorMessage(reason, 'The product could not be removed.'));
      },
    );
  }

  function removeItem(productId: string) {
    if (!storeId) return;

    const key = itemKey(storeId, productId);
    const item = itemsRef.current[key];
    if (item) removeKey(key, item);
  }

  function clearCart() {
    if (!storeId) return;

    for (const [key, item] of Object.entries(itemsRef.current)) {
      if (item.product.storeId === storeId) removeKey(key, item);
    }
  }

  const items = Object.values(itemsByProduct).filter(
    ({product}) => product.storeId === storeId,
  );


  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const dismissError = () => setError(null);

  return (
    <CartContext value={{ gateway, items, itemCount, changeQuantity, removeItem, clearCart, error, dismissError }}>
      {children}
    </CartContext>
  );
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
