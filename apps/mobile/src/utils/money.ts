/** All prices in UniBlip are whole euro cents (see `ScannedProduct.price_in_cents`). */
export const CURRENCY = 'EUR';

const formatter = (() => {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: CURRENCY });
  } catch {
    return null;
  }
})();

/** 129 -> "€1.29" (format depends on the device locale). `null` -> null. */
export function formatPrice(cents: number | null | undefined): string | null {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return null;
  return formatter ? formatter.format(cents / 100) : `${(cents / 100).toFixed(2)} €`;
}
