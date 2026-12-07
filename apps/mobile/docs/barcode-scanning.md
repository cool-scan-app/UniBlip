# Barcode scanning (issues #19–#25, feature #5)

The scanner lets a customer open the camera, scan a product barcode, look it up
in the **active store's** catalog and hand a valid product to the cart.

Store selection (#15), the product catalog endpoint and the shopping cart (#28)
are other people's tasks and are not finished yet. The scanner only talks to
them through small interfaces, with temporary stand-ins, so each one can be
swapped for the real implementation without touching the scanner.

## How it fits together

```text
Home "Scan" button ──(no active store)──> "Choose a store before scanning" hint
        │
        └─(active store)──> /scan  (guarded by <Stack.Protected> in _layout.tsx)
                              │
   CameraView ─detections─> useBarcodeScanner
                              ├─ normalizeBarcode()     barcode.ts
                              ├─ duplicate gate + lock  scan-session.ts
                              └─ CartGateway.scanBarcode  features/cart/cart-gateway.tsx
                                   └─ CartBackend         features/cart/cart-backend.ts
                                        API:  POST /stores/:storeId/cart/items (session from features/session/)
                                        mock: ProductCatalog.lookup (product-catalog.ts) + device-only cart
                              │
                          ScanFeedback (status, messages, retry / scan again / close)
```

| File | Issue | What it does |
| --- | --- | --- |
| `src/app/index.tsx` | #20 | Scan button; shows a hint instead of opening the scanner without a store |
| `src/app/_layout.tsx` | #20, #14 | Providers; `/scan` is only reachable with an active store |
| `src/app/scan.tsx` | #20 | Scanner route, keyed by store id (a new store starts a fresh session) |
| `features/barcode-scanning/components/barcode-scanner-screen.tsx` | #21 | Permissions, camera lifecycle, preview, close |
| `features/barcode-scanning/barcode.ts` | #22 | Supported formats, normalisation, check digits |
| `features/barcode-scanning/scan-session.ts` | #22, #25 | State machine, duplicate suppression |
| `features/barcode-scanning/use-barcode-scanner.ts` | #22, #23, #25 | Detection → lookup → cart, cancellation, retries |
| `features/barcode-scanning/product-catalog.ts` | #23 | Catalog interface, API client, mock catalog |
| `features/barcode-scanning/components/scan-feedback.tsx` | #24 | Feedback for every state |

## Behaviour

**Supported barcodes**: EAN-13, EAN-8, UPC-A and UPC-E. QR codes are detected
only to tell the customer "Not a product barcode"; they are never looked up and
never touch the cart. Other formats (Code 39/93/128, ITF, DataMatrix, PDF417)
are **not** listened for at all: they have weak checksums, so the camera kept
"finding" them in text and reflections, and each extra format slows decoding.

**Ghost reads**: a code only counts once the camera has read the same value
**twice within 1 s**. A single noisy frame is ignored. Reads with a wrong check
digit (partially visible barcodes) are dropped silently instead of showing an error.

**Normalisation**: values are trimmed and check digits verified. EAN-13, UPC-A
and UPC-E are converted to **GTIN-13** (UPC-A `036000291452` → `0036000291452`),
because iOS and Android report UPC codes differently. EAN-8 stays 8 digits.
The catalog should store barcodes in this same form.

**No parallel processing**: a synchronous lock is taken on the first detection.
`<CameraView>` gets one stable `onBarcodeScanned` function and a constant
`barcodeScannerSettings` object: removing or replacing them makes expo-camera
reconfigure the camera, which caused the preview to stutter.

**Duplicates**: the same barcode is ignored as long as it stays in view, and for
3 s after it was last seen. A successful scan clears itself after 1.5 s. The
customer can press **Scan next** to scan the same product again on purpose
(e.g. a second carton of milk).

**Invalid scans never reach the cart**: unknown, unsupported, unreadable and
failed lookups all stop before `addScannedProduct`. A product whose `storeId`
or barcode doesn't match the request is rejected as well.

**Lookups**: 8 s timeout, cancelled when the scanner closes. Failures show
**Try again** (double taps are ignored) and **Scan another**.

**Camera**: mounted only while permission is granted, the screen is focused and
the app is in the foreground, so leaving the scanner releases the camera.
Handled states: checking, ask for permission, permanently denied (with
**Open Settings**), no camera (web/simulator) and camera failed to start.

**Accessibility**: every state has its own icon and text (feedback doesn't rely on
colour alone), status changes are announced to screen readers, and buttons are at least 48 px tall.

## How the pieces connect

See [`app-integration.md`](app-integration.md) for how store selection, the
scanner, the backend and the cart fit together, and how to run everything locally.

- **Product lookup**: `GET {api}/stores/:storeId/products/barcode/:barcode` (in `apps/api`).
  `200 { id, storeId, barcode, name, brand, price_in_cents }`, `404 { "error": … }`.
  A 404 **without** a JSON body is treated as "endpoint missing" (an error).
- **Product model**: `ScannedProduct` in `product-catalog.ts`; prices are whole
  euro cents (`price_in_cents`, `null` = no price). `parseProduct` validates it.
- **Cart handoff**: the scanner only calls `CartGateway.addScannedProduct`.

## Trying it in development

The app uses the **real backend catalog** by default, so scanning a product
only finds it if that store sells it in the database (see the demo products in
`app-integration.md`). Optional switches in `apps/mobile/.env.local` (gitignored,
restart Expo after changing):

```bash
EXPO_PUBLIC_CATALOG_SOURCE=mock    # use the built-in demo products below instead of the backend
EXPO_PUBLIC_DEV_MOCK_STORE=1       # start with "Dev Mock Store" selected (dev builds only)
EXPO_PUBLIC_API_URL=http://192.168.1.10:8000/api/v1   # optional, defaults to your PC's address
```

Development builds also show a **"DEV: type a barcode"** field under the camera,
so the flow can be tested in the web build or a simulator without a camera.

Built-in demo catalog (only with `EXPO_PUBLIC_CATALOG_SOURCE=mock`):

| Barcode | Result |
| --- | --- |
| `6408430000159` | Milk 1 L, 1.29 € |
| `6415600501811` | Rye bread, 2.49 € |
| `6411300000494` | Coffee 500 g, 5.99 € |
| `4006381333931` | Chocolate bar, 1.79 € |
| `96385074` (EAN-8) | Chewing gum, 0.99 € |
| `036000291452` (UPC-A) | Soda can, no price (tests the "Price unavailable" path) |
| `5901234123457` | Simulated catalog failure |
| any other valid EAN | Product not found |
| `HELLO` | Not a product barcode |

Camera scanning works in **Expo Go**; the camera plugin settings in `app.json`
(the iOS permission text) only apply to development/production builds.

## Tests

```bash
npm run test --workspace=mobile
```

The automated tests cover normalisation, the state machine, duplicate
suppression, the API client (404 / errors / timeout / cancel) and the full hook
(no parallel lookups, invalid scans never touch the cart, retries, cancellation
on close).

### Manual device checklist (#19)

Run on one iOS and one Android phone and note the results in issue #19.

- [ ] Scan button without a store shows the hint; with a store it opens the scanner
- [ ] First open asks for camera permission; **Allow** shows the preview
- [ ] Deny permission → explanation; deny permanently → **Open Settings** works
- [ ] EAN-13, EAN-8, UPC-A and UPC-E products are recognised
- [ ] A QR code shows "Not a product barcode"; the cart count doesn't change
- [ ] Holding the phone over one product adds it only once
- [ ] **Scan next** lets you scan the same product again
- [ ] Airplane mode with the API catalog → "No connection…" → **Try again** works once back online
- [ ] Closing the scanner turns the camera indicator off (iOS green dot / Android privacy dot)
- [ ] Sending the app to the background and back resumes the preview
- [ ] Layout fits a small phone (e.g. iPhone SE) without clipped buttons
- [ ] VoiceOver / TalkBack read out the scan result

## Known limitations

- Web only supports scanning in browsers with the `BarcodeDetector` API (Chrome on Android/desktop); the dev text field works everywhere.
- Each scan is added to the session's server cart, but the list shown in the app is still kept in memory: "−", "Remove" and "Clear cart" have no server endpoints yet, so they only change the app's copy.
- `npm run lint` currently crashes for everyone (not caused by this feature): `apps/api` uses
  TypeScript 7, npm hoists it to the root `node_modules`, and ESLint's TypeScript
  parser can't load TypeScript 7. Tracked as part of #8.
