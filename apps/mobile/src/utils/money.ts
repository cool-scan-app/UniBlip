/** All prices in UniBlip are whole euro cents (see `ScannedProduct.price_in_cents`). */
export const CURRENCY = 'EUR';

const formatter = (() => {
  try {
    return new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    return null;
  }
})();

/** 129 -> "1.29 €" (number format depends on the device locale). `null` -> null. */
export function formatPrice(cents: number | null | undefined): string | null {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return null;
  const amount = formatter ? formatter.format(cents / 100) : (cents / 100).toFixed(2);
  return `${amount} €`;
}
