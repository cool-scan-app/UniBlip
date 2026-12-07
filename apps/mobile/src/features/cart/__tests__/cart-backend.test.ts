import { describe, expect, it, jest } from '@jest/globals';

import { ProductLookupError } from '@/features/barcode-scanning/product-catalog';
import { SessionError, type SessionClient } from '@/features/session/session-client';

import { CartUpdateError, createServerCartBackend } from '../cart-backend';

const MILK = '6408430000159';
const milk = { id: 'milk', name: 'Milk', brand: 'Valio', barcode: MILK, storeId: 'store 1', price_in_cents: 129 };

function sessionReturning(respond: (path: string, init?: RequestInit) => Promise<Response>) {
  const authedFetch = jest.fn(respond);
  const session: SessionClient = {
    ensureSession: async () => 'tok',
    refresh: async () => 'active',
    authedFetch,
  };
  return { session, authedFetch };
}

describe('createServerCartBackend', () => {
  it('posts the barcode to the store cart and returns the added product and quantity', async () => {
    const { session, authedFetch } = sessionReturning(async () =>
      Response.json({ status: 'added', product: { ...milk, price_in_cents: '129' }, quantity: 2 }),
    );

    const result = await createServerCartBackend({ session }).scanProduct({ storeId: 'store 1', barcode: MILK });

    expect(result).toEqual({ status: 'added', product: milk, quantity: 2 });
    const [path, init] = authedFetch.mock.calls[0]!;
    expect(path).toBe('/stores/store%201/cart/items');
    expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ barcode: MILK }) });
  });

  it('reports a JSON 404 as not found', async () => {
    const { session } = sessionReturning(async () => Response.json({ error: 'Product not found' }, { status: 404 }));
    await expect(createServerCartBackend({ session }).scanProduct({ storeId: 'store 1', barcode: MILK })).resolves.toEqual({
      status: 'not-found',
    });
  });

  it.each([
    ['a server error', async () => Response.json({ error: 'boom' }, { status: 500 }), 'server'],
    ['a missing endpoint', async () => new Response('Not Found', { status: 404 }), 'server'],
    ['a 401 after the session retry', async () => Response.json({ error: 'expired' }, { status: 401 }), 'server'],
    ['a product for another store', async () => Response.json({ product: { ...milk, storeId: 'x' }, quantity: 1 }), 'bad-response'],
    ['a missing quantity', async () => Response.json({ product: milk }), 'bad-response'],
    ['no connection', async () => Promise.reject(new TypeError('Network request failed')), 'network'],
    ['a session that cannot start', async () => Promise.reject(new SessionError('down', 'server')), 'server'],
  ] as const)('rejects on %s', async (_, respond, reason) => {
    const { session } = sessionReturning(respond);
    const error = await createServerCartBackend({ session })
      .scanProduct({ storeId: 'store 1', barcode: MILK })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProductLookupError);
    expect(error).toMatchObject({ reason });
  });

  it('reports a cancelled scan as aborted', async () => {
    const controller = new AbortController();
    const { session } = sessionReturning(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    const pending = createServerCartBackend({ session }).scanProduct({ storeId: 'store 1', barcode: MILK, signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ reason: 'aborted' });
  });

  it('puts the new quantity for the product in the store cart', async () => {
    const { session, authedFetch } = sessionReturning(async () =>
      Response.json({ status: 'updated', productId: 'milk 1', quantity: 3 }),
    );

    const result = await createServerCartBackend({ session }).setQuantity({
      storeId: 'store 1',
      productId: 'milk 1',
      quantity: 3,
    });

    expect(result).toEqual({ status: 'updated', quantity: 3 });
    const [path, init] = authedFetch.mock.calls[0]!;
    expect(path).toBe('/stores/store%201/cart/items/milk%201');
    expect(init).toMatchObject({ method: 'PUT', body: JSON.stringify({ quantity: 3 }) });
  });

  it('refuses to send a quantity below one without calling the server', async () => {
    const { session, authedFetch } = sessionReturning(async () => Response.json({}));

    await expect(
      createServerCartBackend({ session }).setQuantity({ storeId: 'store 1', productId: 'milk', quantity: 0 }),
    ).rejects.toBeInstanceOf(CartUpdateError);
    expect(authedFetch).not.toHaveBeenCalled();
  });

  it('deletes the product from the store cart', async () => {
    const { session, authedFetch } = sessionReturning(async () =>
      Response.json({ status: 'removed', productId: 'milk 1' }),
    );

    const result = await createServerCartBackend({ session }).removeProduct({ storeId: 'store 1', productId: 'milk 1' });

    expect(result).toEqual({ status: 'removed' });
    const [path, init] = authedFetch.mock.calls[0]!;
    expect(path).toBe('/stores/store%201/cart/items/milk%201');
    expect(init).toMatchObject({ method: 'DELETE' });
  });

  it('reports a product that is not in the cart as not found', async () => {
    const { session } = sessionReturning(async () => Response.json({ error: 'Product not found in cart' }, { status: 404 }));
    const backend = createServerCartBackend({ session });

    await expect(backend.setQuantity({ storeId: 's', productId: 'milk', quantity: 2 })).resolves.toEqual({
      status: 'not-found',
    });
    await expect(backend.removeProduct({ storeId: 's', productId: 'milk' })).resolves.toEqual({ status: 'not-found' });
  });

  it.each([
    ['a server error', async () => Response.json({ error: 'boom' }, { status: 500 }), 'server'],
    ['a missing endpoint', async () => new Response('Not Found', { status: 404 }), 'server'],
    ['a rejected quantity', async () => Response.json({ error: 'Invalid quantity' }, { status: 400 }), 'server'],
    ['a different product', async () => Response.json({ productId: 'bread', quantity: 2 }), 'bad-response'],
    ['a missing quantity', async () => Response.json({ productId: 'milk' }), 'bad-response'],
    ['no connection', async () => Promise.reject(new TypeError('Network request failed')), 'network'],
    ['a session that cannot start', async () => Promise.reject(new SessionError('down', 'server')), 'server'],
  ] as const)('rejects a quantity change on %s', async (_, respond, reason) => {
    const { session } = sessionReturning(respond);
    const error = await createServerCartBackend({ session })
      .setQuantity({ storeId: 'store 1', productId: 'milk', quantity: 2 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CartUpdateError);
    expect(error).toMatchObject({ reason });
  });

  it('rejects a removal the server could not do', async () => {
    const { session } = sessionReturning(async () => Response.json({ error: 'boom' }, { status: 500 }));
    await expect(
      createServerCartBackend({ session }).removeProduct({ storeId: 'store 1', productId: 'milk' }),
    ).rejects.toMatchObject({ name: 'CartUpdateError', reason: 'server' });
  });
});
