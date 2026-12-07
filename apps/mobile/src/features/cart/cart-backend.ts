/**
 * Where a scan is turned into a cart addition.
 *
 *  - `createServerCartBackend`: one request that looks the barcode up in the
 *    store and adds it to this session's server cart for that store.
 *  - `createLocalCartBackend`: only looks the barcode up in a `ProductCatalog`
 *    (the demo catalog); the cart itself stays on the device.
 *
 * Backend contract (mounted under `/api/v1`, which is part of the session's `baseUrl`):
 *   POST {baseUrl}/stores/:storeId/cart/items   Authorization: Bearer <token>
 *   body { barcode }
 *   200 -> { status: "added", product: { id, name, brand, barcode, storeId, price_in_cents }, quantity }
 *   404 -> { error: "Product not found" }   (nothing is added and no cart is created)
 *   401 -> no or expired session (handled by `SessionClient.authedFetch`)
 * `barcode` is the canonical GTIN produced by `normalizeBarcode`.
 *
 * Failures reject with `ProductLookupError`, like the catalog lookup.
 */
import {
  parseProduct,
  ProductLookupError,
  type ProductCatalog,
  type ScannedProduct,
} from '@/features/barcode-scanning/product-catalog';
import { SessionError, type SessionClient } from '@/features/session/session-client';

export type CartScanRequest = {
  storeId: string;
  barcode: string;
  signal?: AbortSignal;
};

export type CartScanResult =
  /** `quantity` is the server cart's quantity after the addition (server backend only). */
  | { status: 'added'; product: ScannedProduct; quantity?: number }
  | { status: 'not-found' };

export interface CartBackend {
  /** Adds one unit of the product with this barcode in this store, if the store sells it. */
  scanProduct(request: CartScanRequest): Promise<CartScanResult>;
}

const DEFAULT_TIMEOUT_MS = 8000;

export function createServerCartBackend({
  session,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: {
  session: SessionClient;
  timeoutMs?: number;
}): CartBackend {
  return {
    async scanProduct({ storeId, barcode, signal }) {
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      const forwardAbort = () => controller.abort();
      if (signal?.aborted) controller.abort();
      signal?.addEventListener('abort', forwardAbort);

      let response: Response;
      try {
        response = await session.authedFetch(`/stores/${encodeURIComponent(storeId)}/cart/items`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ barcode }),
          signal: controller.signal,
        });
      } catch (error) {
        if (signal?.aborted) throw new ProductLookupError('The product lookup was cancelled.', 'aborted');
        if (timedOut) throw new ProductLookupError('The product lookup took too long.', 'timeout');
        if (error instanceof SessionError) throw new ProductLookupError(error.message, error.reason);
        throw new ProductLookupError('Could not reach the product catalog.', 'network');
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', forwardAbort);
      }

      const body: unknown = await response.json().catch(() => undefined);

      if (response.status === 404) {
        // A JSON 404 means "no such product in this store". A non-JSON 404
        // means the endpoint itself is missing, which is a server problem.
        if (body && typeof body === 'object') return { status: 'not-found' };
        throw new ProductLookupError('The cart service is not available.', 'server');
      }
      if (!response.ok) {
        throw new ProductLookupError(`The cart service returned an error (${response.status}).`, 'server');
      }

      const { product: rawProduct, quantity } = (body ?? {}) as { product?: unknown; quantity?: unknown };
      const product = parseProduct(rawProduct);
      if (!product || typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1) {
        throw new ProductLookupError('The cart service sent an unexpected response.', 'bad-response');
      }
      if (product.storeId !== storeId || product.barcode !== barcode) {
        throw new ProductLookupError('The cart service returned a different product.', 'bad-response');
      }
      return { status: 'added', product, quantity };
    },
  };
}

export function createLocalCartBackend(catalog: ProductCatalog): CartBackend {
  return {
    async scanProduct(request) {
      const result = await catalog.lookup(request);
      return result.status === 'found' ? { status: 'added', product: result.product } : result;
    },
  };
}
