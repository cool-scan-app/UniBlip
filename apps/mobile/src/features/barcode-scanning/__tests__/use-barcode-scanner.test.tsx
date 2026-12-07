import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import { CartAddError, type CartGateway, type CartGatewayScanResult } from '@/features/cart/cart-gateway';
import type { Store } from '@/features/store-selection/active-store';

import { ProductLookupError, type ScannedProduct } from '../product-catalog';
import { useBarcodeScanner } from '../use-barcode-scanner';

const store: Store = { id: 'store-1', name: 'Test Store', latitude: 0, longitude: 0 };
const MILK = '6408430000159';
const milk: ScannedProduct = { id: 'milk', name: 'Milk', barcode: MILK, brand: 'Valio', storeId: store.id, price_in_cents: 129 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function setup({
  scanBarcode = async ({ barcode }) => (barcode === MILK ? { status: 'added', product: milk } : { status: 'not-found' }),
}: {
  scanBarcode?: CartGateway['scanBarcode'];
} = {}) {
  let clock = 0;
  const cart = { scanBarcode: jest.fn(scanBarcode) };
  const hook = await renderHook(() => useBarcodeScanner({ store, cart, cooldownMs: 3000, now: () => clock }));
  return {
    ...hook,
    cart,
    advanceClock: (ms: number) => {
      clock += ms;
    },
    scan: (type: string, data: string) => act(() => hook.result.current.onBarcodeScanned?.({ type, data })),
    /** One live camera frame that decoded a barcode. */
    frame: (type: string, data: string) => act(() => hook.result.current.onCameraBarcodeScanned({ type, data })),
  };
}

describe('useBarcodeScanner camera frames', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('ignores a single "ghost" read and acts once the code is read twice', async () => {
    const t = await setup();
    await t.frame('ean13', MILK);
    expect(t.cart.scanBarcode).not.toHaveBeenCalled();
    expect(t.result.current.state.status).toBe('scanning');

    t.advanceClock(100);
    await t.frame('ean13', MILK);
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(1);
  });

  it('does not confirm reads that are too far apart or of different codes', async () => {
    const t = await setup();
    await t.frame('ean13', MILK);
    t.advanceClock(1500);
    await t.frame('ean13', MILK); // first read expired, this starts a new count
    await t.frame('ean13', '4006381333931'); // a different code resets the count
    expect(t.cart.scanBarcode).not.toHaveBeenCalled();
  });

  it('silently drops misreads (wrong check digit) instead of showing an error', async () => {
    const t = await setup();
    for (let i = 0; i < 10; i++) {
      t.advanceClock(50);
      await t.frame('ean13', '4006381333932');
    }
    expect(t.result.current.state.status).toBe('scanning');
    expect(t.cart.scanBarcode).not.toHaveBeenCalled();
  });

  it('keeps the same camera handler across renders so the camera is not reconfigured', async () => {
    const t = await setup();
    const handler = t.result.current.onCameraBarcodeScanned;
    await t.frame('ean13', MILK);
    await t.frame('ean13', MILK);
    expect(t.result.current.state.status).toBe('added');
    expect(t.result.current.onCameraBarcodeScanned).toBe(handler);
  });

  it('never re-adds a product that stays in view, even across auto-resume', async () => {
    const t = await setup();
    // Holding the phone over the milk for 10 seconds at ~10 frames per second.
    for (let elapsed = 0; elapsed < 10_000; elapsed += 100) {
      t.advanceClock(100);
      await t.frame('ean13', MILK);
      await act(async () => {
        jest.advanceTimersByTime(100);
      });
    }
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(1);
  });

  it('can add the same product again after it left the view', async () => {
    const t = await setup();
    await t.frame('ean13', MILK);
    await t.frame('ean13', MILK);
    await act(async () => {
      jest.advanceTimersByTime(1500); // auto-resume after "Added"
    });
    t.advanceClock(5000); // camera pointed elsewhere for 5 s
    await t.frame('ean13', MILK);
    await t.frame('ean13', MILK);
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(2);
  });
});

describe('useBarcodeScanner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('scans a valid barcode into the active store\'s cart once', async () => {
    const t = await setup();
    await t.scan('ean13', MILK);
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(1);
    expect(t.cart.scanBarcode).toHaveBeenCalledWith(expect.objectContaining({ storeId: 'store-1', barcode: MILK }));
    expect(t.result.current.state.status).toBe('added');
  });

  it('does not start parallel lookups for a burst of detections', async () => {
    const pending = deferred<CartGatewayScanResult>();
    const t = await setup({ scanBarcode: () => pending.promise });

    await act(async () => {
      // The camera fires many callbacks before React re-renders.
      const handler = t.result.current.onBarcodeScanned!;
      for (let i = 0; i < 10; i++) handler({ type: 'ean13', data: MILK });
      handler({ type: 'ean13', data: '4006381333931' });
    });
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(1);
    expect(t.result.current.onBarcodeScanned).toBeUndefined();

    await act(async () => pending.resolve({ status: 'added', product: milk }));
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(1);
    expect(t.result.current.state.status).toBe('added');
  });

  it('handles unknown, unsupported and failed scans', async () => {
    const t = await setup({
      scanBarcode: async ({ barcode }) => {
        if (barcode === '4006381333931') throw new ProductLookupError('down', 'server');
        return { status: 'not-found' };
      },
    });

    await t.scan('qr', 'https://example.com');
    expect(t.result.current.state.status).toBe('unsupported');
    await act(async () => t.result.current.resume({ intentional: true }));

    await t.scan('ean13', '4006381333932'); // bad check digit
    expect(t.result.current.state).toMatchObject({ status: 'unsupported', reason: 'invalid-value' });
    await act(async () => t.result.current.resume({ intentional: true }));

    await t.scan('ean13', '6411300000494');
    expect(t.result.current.state.status).toBe('not-found');
    await act(async () => t.result.current.resume({ intentional: true }));

    await t.scan('ean13', '4006381333931');
    expect(t.result.current.state.status).toBe('lookup-failed');

    // Unsupported codes are never sent to the cart at all.
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(2);
  });

  it('ignores the same product while it stays in view after auto-resume', async () => {
    const t = await setup();
    await t.scan('ean13', MILK);
    expect(t.result.current.state.status).toBe('added');

    // Auto-resume after the success message.
    await act(async () => jest.advanceTimersByTime(1500));
    expect(t.result.current.state.status).toBe('scanning');

    // Camera still pointed at the milk: keeps reporting it.
    for (let i = 0; i < 5; i++) {
      t.advanceClock(500);
      await t.scan('ean13', MILK);
    }
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(1);
  });

  it('lets the customer scan the same product again intentionally', async () => {
    const t = await setup();
    await t.scan('ean13', MILK);
    await act(async () => t.result.current.resume({ intentional: true }));
    await t.scan('ean13', MILK);
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(2);
  });

  it('retries a failed lookup without allowing double retries', async () => {
    let fail = true;
    const t = await setup({
      scanBarcode: async () => {
        if (fail) throw new ProductLookupError('offline', 'network');
        return { status: 'added', product: milk };
      },
    });
    await t.scan('ean13', MILK);
    expect(t.result.current.state).toMatchObject({ status: 'lookup-failed' });
    expect(t.result.current.state.status === 'lookup-failed' && t.result.current.state.message).toMatch(/connection/i);

    fail = false;
    await act(async () => {
      t.result.current.retry();
      t.result.current.retry();
    });
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(2);
    expect(t.result.current.state.status).toBe('added');
  });

  it('shows why the cart refused a scan and can retry it', async () => {
    let calls = 0;
    const t = await setup({
      scanBarcode: async () => {
        calls++;
        if (calls === 1) throw new CartAddError('Choose a store before adding products.');
        return { status: 'added', product: milk };
      },
    });
    await t.scan('ean13', MILK);
    expect(t.result.current.state).toMatchObject({
      status: 'lookup-failed',
      message: 'Choose a store before adding products.',
    });
    await act(async () => t.result.current.retry());
    expect(t.result.current.state.status).toBe('added');
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(2);
  });

  it('cancels the pending lookup when the scanner closes', async () => {
    let signal: AbortSignal | undefined;
    const t = await setup({
      scanBarcode: (request) => {
        signal = request.signal;
        return new Promise(() => {});
      },
    });
    await t.scan('ean13', MILK);
    expect(signal?.aborted).toBe(false);
    await t.unmount();
    expect(signal?.aborted).toBe(true);
  });

  it('ignores a stale retry callback after a successful addition', async () => {
    let catalogAvailable = false;

    const t = await setup({
      scanBarcode: async () => {
        if (!catalogAvailable) {
          throw new ProductLookupError('offline', 'network');
        }

        return { status: 'added', product: milk };
      },
    });

    await t.scan('ean13', MILK);
    expect(t.result.current.state.status).toBe('lookup-failed');

    const retryFromFailedScan = t.result.current.retry;
    catalogAvailable = true;

    await act(async () => {
      retryFromFailedScan();
    });

    expect(t.result.current.state.status).toBe('added');
    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(2);

    await act(async () => {
      retryFromFailedScan();
    });

    expect(t.cart.scanBarcode).toHaveBeenCalledTimes(2);
  });

});
