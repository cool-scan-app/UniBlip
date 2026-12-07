import { describe, expect, it, jest } from '@jest/globals';

import { ProductLookupError } from '@/features/barcode-scanning/product-catalog';
import { SessionError, type SessionClient } from '@/features/session/session-client';

import { createServerCartBackend } from '../cart-backend';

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
});
