/**
 * Where cart changes are sent.
 *
 *  - `createServerCartBackend`: the session's server cart for each store. A
 *    scan looks the barcode up and adds it in one request; quantity changes
 *    and removals update that cart.
 *  - `createLocalCartBackend`: only looks the barcode up in a `ProductCatalog`
 *    (the demo catalog); the cart itself stays on the device.
 *
 * Backend contract (mounted under `/api/v1`, which is part of the session's `baseUrl`),
 * every request with `Authorization: Bearer <token>`:
 *   POST {baseUrl}/stores/:storeId/cart/items   body { barcode }
 *     200 -> { status: "added", product: { id, name, brand, barcode, storeId, price_in_cents }, quantity }
 *     404 -> { error: "Product not found" }   (nothing is added and no cart is created)
 *   PUT {baseUrl}/stores/:storeId/cart/items/:productId   body { quantity }   (whole number ≥ 1)
 *     200 -> { status: "updated", productId, quantity }
 *     404 -> { error }   (no cart for this store, or the product is not in it)
 *   DELETE {baseUrl}/stores/:storeId/cart/items/:productId
 *     200 -> { status: "removed", productId }
 *     404 -> { error }   (already gone; reported as `not-found`)
 *   401 -> no or expired session (handled by `SessionClient.authedFetch`)
 * `barcode` is the canonical GTIN produced by `normalizeBarcode`. PUT sets an
 * absolute quantity, so repeating it is harmless.
 *
 * Scan failures reject with `ProductLookupError`, like the catalog lookup;
 * quantity and removal failures reject with `CartUpdateError`.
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

export type CartItemRequest = {
  storeId: string;
  productId: string;
  signal?: AbortSignal;
};

export type CartQuantityRequest = CartItemRequest & {
  /** The new quantity: a whole number ≥ 1. */
  quantity: number;
};

export type CartQuantityResult =
  /** `quantity` is the cart's quantity after the change. */
  | { status: 'updated'; quantity: number }
  /** The product is not in this store's cart. */
  | { status: 'not-found' };

export type CartRemoveResult = { status: 'removed' } | { status: 'not-found' };

export interface CartBackend {
  /** Adds one unit of the product with this barcode in this store, if the store sells it. */
  scanProduct(request: CartScanRequest): Promise<CartScanResult>;
  /** Sets the quantity of a product that is already in this store's cart. */
  setQuantity(request: CartQuantityRequest): Promise<CartQuantityResult>;
  /** Removes a product from this store's cart. */
  removeProduct(request: CartItemRequest): Promise<CartRemoveResult>;
}

export class CartUpdateError extends Error {
  constructor(
    message: string,
    readonly reason: ProductLookupError['reason'],
  ) {
    super(message);
    this.name = 'CartUpdateError';
  }
}

const DEFAULT_TIMEOUT_MS = 8000;

type RequestFailure = { message: string; reason: ProductLookupError['reason'] };

/**
 * Sends one session request with a timeout and the caller's abort signal.
 * Failures before a response arrive are passed to `fail`, which throws.
 */
async function sendWithTimeout(
  session: SessionClient,
  path: string,
  init: RequestInit,
  { signal, timeoutMs, fail }: { signal?: AbortSignal; timeoutMs: number; fail: (failure: RequestFailure) => never },
): Promise<{ response: Response; body: unknown }> {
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
    response = await session.authedFetch(path, {
      ...init,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      signal: controller.signal,
    });
  } catch (error) {
    if (signal?.aborted) return fail({ message: 'The request was cancelled.', reason: 'aborted' });
    if (timedOut) return fail({ message: 'The cart service took too long to answer.', reason: 'timeout' });
    if (error instanceof SessionError) return fail({ message: error.message, reason: error.reason });
    return fail({ message: 'Could not reach the cart service.', reason: 'network' });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }

  const body: unknown = await response.json().catch(() => undefined);
  return { response, body };
}

/** A JSON 404 is the API's "not in this cart"; a non-JSON 404 means the endpoint itself is missing. */
function isJsonNotFound(response: Response, body: unknown) {
  return response.status === 404 && body !== null && typeof body === 'object';
}

function cartItemPath(storeId: string, productId: string) {
  return `/stores/${encodeURIComponent(storeId)}/cart/items/${encodeURIComponent(productId)}`;
}

export function createServerCartBackend({
  session,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: {
  session: SessionClient;
  timeoutMs?: number;
}): CartBackend {
  const failUpdate = ({ message, reason }: RequestFailure): never => {
    throw new CartUpdateError(message, reason);
  };

  return {
    async scanProduct({ storeId, barcode, signal }) {
      const { response, body } = await sendWithTimeout(
        session,
        `/stores/${encodeURIComponent(storeId)}/cart/items`,
        { method: 'POST', body: JSON.stringify({ barcode }) },
        {
          signal,
          timeoutMs,
          fail: ({ message, reason }) => {
            if (reason === 'aborted') throw new ProductLookupError('The product lookup was cancelled.', reason);
            if (reason === 'timeout') throw new ProductLookupError('The product lookup took too long.', reason);
            if (reason === 'network') throw new ProductLookupError('Could not reach the product catalog.', reason);
            throw new ProductLookupError(message, reason);
          },
        },
      );

      if (response.status === 404) {
        // A JSON 404 means "no such product in this store". A non-JSON 404
        // means the endpoint itself is missing, which is a server problem.
        if (isJsonNotFound(response, body)) return { status: 'not-found' };
        throw new ProductLookupError('The cart service is not available.', 'server');
      }
      if (!response.ok) {
        throw new ProductLookupError(`The cart service returned an error (${response.status}).`, 'server');
      }

      const { product: rawProduct, quantity } = (body ?? {}) as { product?: unknown; quantity?: unknown };
      const product = parseProduct(rawProduct);
      if (!product || !isQuantity(quantity)) {
        throw new ProductLookupError('The cart service sent an unexpected response.', 'bad-response');
      }
      if (product.storeId !== storeId || product.barcode !== barcode) {
        throw new ProductLookupError('The cart service returned a different product.', 'bad-response');
      }
      return { status: 'added', product, quantity };
    },

    async setQuantity({ storeId, productId, quantity, signal }) {
      if (!isQuantity(quantity)) {
        throw new CartUpdateError('The quantity must be a whole number of at least 1.', 'bad-response');
      }

      const { response, body } = await sendWithTimeout(
        session,
        cartItemPath(storeId, productId),
        { method: 'PUT', body: JSON.stringify({ quantity }) },
        { signal, timeoutMs, fail: failUpdate },
      );

      if (isJsonNotFound(response, body)) return { status: 'not-found' };
      if (!response.ok) {
        throw new CartUpdateError(`The cart service returned an error (${response.status}).`, 'server');
      }

      const { productId: returnedId, quantity: returnedQuantity } = (body ?? {}) as {
        productId?: unknown;
        quantity?: unknown;
      };
      if (returnedId !== productId || !isQuantity(returnedQuantity)) {
        throw new CartUpdateError('The cart service sent an unexpected response.', 'bad-response');
      }
      return { status: 'updated', quantity: returnedQuantity };
    },

    async removeProduct({ storeId, productId, signal }) {
      const { response, body } = await sendWithTimeout(
        session,
        cartItemPath(storeId, productId),
        { method: 'DELETE' },
        { signal, timeoutMs, fail: failUpdate },
      );

      if (isJsonNotFound(response, body)) return { status: 'not-found' };
      if (!response.ok) {
        throw new CartUpdateError(`The cart service returned an error (${response.status}).`, 'server');
      }
      return { status: 'removed' };
    },
  };
}

function isQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

export function createLocalCartBackend(catalog: ProductCatalog): CartBackend {
  return {
    async scanProduct(request) {
      const result = await catalog.lookup(request);
      return result.status === 'found' ? { status: 'added', product: result.product } : result;
    },
    // The cart lives on the device, so there is nothing to store.
    async setQuantity({ quantity }) {
      return { status: 'updated', quantity };
    },
    async removeProduct() {
      return { status: 'removed' };
    },
  };
}
