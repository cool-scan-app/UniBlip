import { describe, expect, it } from '@jest/globals';

import { formatPrice } from '@/utils/money';
import type { CartItem } from '../cart-gateway';
import { calculateCartSummary } from '../cart-summary';

function item(id: string, quantity: number, price_in_cents: number | null): CartItem {
  return {
    quantity,
    product: {
      id,
      name: id,
      brand: null,
      barcode: '6408430000159',
      storeId: 'test-store',
      price_in_cents,
    },
  };
}

describe('#31 cart summary', () => {
  it('formats euro prices after the locale-formatted amount', () => {
    const formatAmount = (value: number) => new Intl.NumberFormat(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
    expect(formatPrice(129)).toBe(`${formatAmount(1.29)} €`);
    expect(formatPrice(0)).toBe(`${formatAmount(0)} €`);
    expect(formatPrice(null)).toBeNull();
  });

  it('multiplies each unit price by its quantity and adds the amounts exactly', () => {
    // 3 × 0.10 + 1 × 0.20 + 2 × 1.29 = 3.08 (would be 3.0800000000000005 with float euros)
    const summary = calculateCartSummary([item('apples', 3, 10), item('pears', 1, 20), item('milk', 2, 129)]);

    expect(summary).toEqual({ itemCount: 6, subtotalInCents: 308, hasUnpricedItems: false });
  });

  it('includes free products and flags products with missing prices', () => {
    const summary = calculateCartSummary([item('free sample', 2, 0), item('missing price', 1, null)]);

    expect(summary).toEqual({ itemCount: 3, subtotalInCents: 0, hasUnpricedItems: true });
  });

  it('returns zero for an empty cart', () => {
    expect(calculateCartSummary([])).toEqual({ itemCount: 0, subtotalInCents: 0, hasUnpricedItems: false });
  });
});
