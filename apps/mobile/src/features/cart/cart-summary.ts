import type { CartItem } from './cart-gateway';

export type CartSummary = {
  /** Total units in the cart. */
  itemCount: number;
  /** Sum of price × quantity for every priced item, in euro cents (exact integer maths). */
  subtotalInCents: number;
  /** True when at least one item has no price, so the subtotal is incomplete. */
  hasUnpricedItems: boolean;
};

/**
 * Cart totals (#31). This is also what Checkout will read later.
 * Prices are whole cents, so adding them up is exact (no 0.1 + 0.2 problems).
 */
export function calculateCartSummary(items: readonly CartItem[]): CartSummary {
  let itemCount = 0;
  let subtotalInCents = 0;
  let hasUnpricedItems = false;

  for (const { product, quantity } of items) {
    itemCount += quantity;
    if (product.price_in_cents === null) {
      hasUnpricedItems = true;
    } else {
      subtotalInCents += product.price_in_cents * quantity;
    }
  }

  return { itemCount, subtotalInCents, hasUnpricedItems };
}
