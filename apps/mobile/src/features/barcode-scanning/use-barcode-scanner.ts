/**
 * Connects camera detections -> normalisation -> cart scan (issues #22, #23, #25).
 * The cart gateway looks the barcode up in the store and adds it in one step
 * (`POST /stores/:storeId/cart/items` with the real API). UI-agnostic: the screen renders `state` and wires
 * `onBarcodeScanned` to <CameraView>.
 */
import { useEffect, useReducer, useRef, useState } from 'react';

import { CartAddError, type CartGateway } from '@/features/cart/cart-gateway';
import type { Store } from '@/features/store-selection/active-store';

import { detectionKey, normalizeBarcode } from './barcode';
import { ProductLookupError } from './product-catalog';
import {
  AUTO_RESUME_MS,
  createDuplicateGate,
  createReadConfirmer,
  initialScanState,
  isAcceptingDetections,
  scanReducer,
  type DuplicateGate,
  type ReadConfirmer,
} from './scan-session';

export type BarcodeDetection = { type: string; data: string };

type Options = {
  store: Store;
  cart: CartGateway;
  cooldownMs?: number;
  /** How many identical camera reads confirm a barcode. */
  requiredReads?: number;
  /** Injected for tests. */
  now?: () => number;
};

export function useBarcodeScanner({ store, cart, cooldownMs = 3000, requiredReads = 2, now = Date.now }: Options) {
  const [state, dispatch] = useReducer(scanReducer, initialScanState);

  // Synchronous lock: the camera can fire several callbacks before React
  // re-renders, so state alone can't prevent parallel processing.
  const busyRef = useRef(false);
  const addedForCurrentScanRef = useRef(false);
  // Prevents a double-tapped "Try again" from running two requests.
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const gateRef = useRef<DuplicateGate | null>(null);

  const confirmerRef = useRef<ReadConfirmer | null>(null);

  function gate(): DuplicateGate {
    gateRef.current ??= createDuplicateGate({ cooldownMs });
    return gateRef.current;
  }

  function confirmer(): ReadConfirmer {
    confirmerRef.current ??= createReadConfirmer({ requiredReads, windowMs: 1000 });
    return confirmerRef.current;
  }

  // Cancel any pending scan request when the scanner closes.
  useEffect(() => () => abortRef.current?.abort(), []);

  async function scanIntoCart(barcode: string) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    // Capture the store now so a late response can't be applied to another store.
    const storeId = store.id;
    inFlightRef.current = true;
    dispatch({ type: 'lookup-started', barcode });

    try {
      let result;
      try {
        result = await cart.scanBarcode({ storeId, barcode, signal: controller.signal });
      } catch (error) {
        if (!controller.signal.aborted) {
          dispatch({ type: 'lookup-failed', message: messageFor(error, 'Something went wrong while looking up the product.') });
        }
        return;
      }
      if (result.status === 'added') addedForCurrentScanRef.current = true;
      if (controller.signal.aborted) return;

      if (result.status === 'not-found') {
        dispatch({ type: 'lookup-not-found' });
        return;
      }

      // The gateway has already added the product, so go straight to "added".
      dispatch({ type: 'cart-add-started', product: result.product });
      dispatch({ type: 'cart-add-succeeded' });
    } finally {
      inFlightRef.current = false;
    }
  }

  /**
   * Live camera frames. Runs for every decoded frame, so it must stay cheap:
   * misreads are dropped silently, a code must be read twice before it counts,
   * and while a result is shown the product still in view keeps being ignored.
   */
  function onCameraDetection(detection: BarcodeDetection) {
    const barcode = normalizeBarcode(detection.type, detection.data);
    // Partial reads with a wrong check digit are camera noise, not user errors.
    if (barcode.kind === 'unsupported' && barcode.reason === 'invalid-value') return;
    const key = detectionKey(barcode);
    if (busyRef.current) {
      gate().refresh(key, now());
      return;
    }
    if (!confirmer().confirm(key, now())) return;
    onBarcodeScanned(detection);
  }

  // A stable function for <CameraView>: changing or removing `onBarcodeScanned`
  // makes expo-camera reconfigure the camera, which stutters the preview.
  const cameraHandlerRef = useRef(onCameraDetection);
  useEffect(() => {
    cameraHandlerRef.current = onCameraDetection;
  });
  const [onCameraBarcodeScanned] = useState(() => (detection: BarcodeDetection) => cameraHandlerRef.current(detection));

  /** A confirmed detection (or typed barcode in development). */
  function onBarcodeScanned(detection: BarcodeDetection) {
    if (busyRef.current) return;
    const barcode = normalizeBarcode(detection.type, detection.data);
    if (!gate().accept(detectionKey(barcode), now())) return;
    addedForCurrentScanRef.current = false;
    busyRef.current = true;
    if (barcode.kind === 'unsupported') {
      dispatch({ type: 'unsupported-detected', reason: barcode.reason, barcodeType: detection.type });
      return;
    }
    void scanIntoCart(barcode.gtin);
  }

  /**
   * Returns to scanning. `intentional` = the customer pressed "Scan next", which
   * allows the same product to be scanned again straight away.
   */
  function resume({ intentional }: { intentional: boolean }) {
    if (state.status === 'adding-to-cart' || state.status === 'scanning') return;
    abortRef.current?.abort();
    if (intentional) gate().reset();
    else gate().touch(now());
    confirmer().reset();
    busyRef.current = false;
    dispatch({ type: 'resume' });
  }

  function retry() {
    if (inFlightRef.current || addedForCurrentScanRef.current) return;

    if (state.status === 'lookup-failed') {
      void scanIntoCart(state.barcode);
    } else if (state.status === 'cart-failed') {
      void scanIntoCart(state.product.barcode);
    }
  }

  // Successful and "not a product" results clear themselves after a moment.
  const autoResumeMs = AUTO_RESUME_MS[state.status];
  useEffect(() => {
    if (autoResumeMs === undefined) return;
    const timer = setTimeout(() => {
      gateRef.current?.touch(now());
      busyRef.current = false;
      dispatch({ type: 'resume' });
    }, autoResumeMs);
    return () => clearTimeout(timer);
  }, [state, autoResumeMs, now]);

  return {
    state,
    /** Pass to <CameraView onBarcodeScanned>. Stable and always defined (see above). */
    onCameraBarcodeScanned,
    /** A single confirmed detection, e.g. a typed barcode. Undefined while busy. */
    onBarcodeScanned: isAcceptingDetections(state) ? onBarcodeScanned : undefined,
    resume,
    retry,
  };
}

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof CartAddError) return error.message;
  if (error instanceof ProductLookupError) {
    switch (error.reason) {
      case 'network':
        return 'No connection to the product catalog. Check your internet connection and try again.';
      case 'timeout':
        return 'The product catalog is taking too long to answer. Please try again.';
      case 'bad-response':
        return 'The store returned incomplete or mismatched product details.';
      default:
        return 'The product catalog is not available right now. Please try again.';
    }
  }
  return fallback;
}
