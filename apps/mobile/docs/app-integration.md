# How the app fits together

Store selection (#4), barcode scanning (#5) and the shopping cart (#6) were
built on separate branches. This page describes how they work together on
`main` and how to run the whole thing locally.

## The customer flow

```text
Home ──"Choose a store"──> Store picker ──GET /stores-addresses──> backend
  │                            │ pick a store → active store (#15), back to Home
  │
  ├──Scan──(no store)──> "Select a Store First" → Store picker
  │
  └──Scan──(store)──> Scanner ──POST /stores/:storeId/cart/items { barcode }──> backend
                         │ (first scan: POST /session; token kept in expo-secure-store)
                         │ found → added to that store's cart, "Added …"
                         │ not found / QR / error → message, cart untouched
                         ▼
                       Cart (badge on Home shows the item count)
```

| Piece | Where | Notes |
| --- | --- | --- |
| Active store (#15) | `features/store-selection/active-store.tsx` | `useActiveStore()`; kept for the app session |
| Store picker (#16) | `features/store-selection/components/store-selection-screen.tsx`, route `/store-picker` | Loading, empty and error (retry) states; current store marked |
| Store list API | `features/store-selection/store-api.ts` | `GET {api}/stores-addresses`, 8 s timeout |
| Scanner (#19–#25) | `features/barcode-scanning/` | See [`barcode-scanning.md`](barcode-scanning.md) |
| Product model | `features/barcode-scanning/product-catalog.ts` | `ScannedProduct`, `price_in_cents` (`null` = no price) |
| Session | `features/session/` | Started lazily on the first scan; token in expo-secure-store (localStorage on web); 401 → new session, retried once; checked with `GET /session` on start-up and on return to the foreground |
| Cart backend | `features/cart/cart-backend.ts` | `POST /stores/:storeId/cart/items` per scan, or the demo catalog with `EXPO_PUBLIC_CATALOG_SOURCE=mock` |
| Cart (#26–#31) | `features/cart/cart-gateway.tsx`, `cart-summary.ts`, route `/cart` | See rules below |
| Prices | `utils/money.ts` | `formatPrice(cents)`, locale-formatted amount followed by € |
| Backend address | `config/integration.ts` | `getApiBaseUrl()` → `http://<your PC>:8000/api/v1` |

Cart product images use a shared placeholder until the catalog provides images.

### Cart rules (#30)

- Every cart item belongs to the store it was scanned in. Each store has its own
  cart: switching stores shows that store's cart, switching back restores it.
- Scanning a product that's already in the cart adds 1 to its quantity.
  Holding the camera over a product never adds it twice; "Scan next" allows it.
- Quantities are whole numbers ≥ 1. "−" stops at 1; "Remove" deletes the line;
  "Clear cart" asks for confirmation and only clears the current store's cart.
- Totals (#31) are calculated in whole cents, so they are always exact.
  Items without a price show "Price unavailable" and the subtotal says
  "Priced items subtotal".
- The cart shows a total when all items are priced. Discounts are not yet
  supported. Checkout opens an order review (`/checkout`); payment isn't built,
  so its Pay button is disabled.
- Checkout can later read `useCart().items`, `useCart().itemCount` and
  `calculateCartSummary(items)`.

## Running everything locally

1. Database: PostgreSQL 18 running, `apps/api/.env` with `DATABASE_URL` (see `apps/api/README.md`).
2. From the repository root: `npm install`
3. In `apps/api`: apply migrations and add the demo data
   ```bash
   npm run migrate:apply
   npx tsx mock-data/store_data_script.ts
   npx tsx mock-data/store_product_data_script.ts
   ```
   Both scripts can be run again safely.
4. From the repository root, in two terminals: `npm run api-dev` and `npm run dev`
   (or `npm run web` for the browser).

### Demo products (sold in **Citymarket Kupittaa**)

| Barcode | Product | Price |
| --- | --- | --- |
| `6420256013625` | Mynthon Original, Sitruuna Hunaja | 2.99 € |
| `6437005058516` | Vaasan 100 Kaura | 3.49 € |
| `6420256015605` | Jenkki Professional, classic spearmint | 2.49 € |
| `6409770080603` | Rosten Siemen Rapeat | 4.49 € |
| `6410405093134` | Pirkka Arrabbiata Pesto | 2.79 € |
| `6418795100302` | Salosen Pimeäpullo Sinappi | 1.49 € |
| `7311310031015` | Santa Maria Taco Original | 3.99 € |
| `7310240650082` | Felix Tomaattiketchup | 2.19 € |

The other demo stores (IKEA Raisio, Café Arken) have no products yet, so every
scan there shows "Product not found". That is correct behaviour, not a bug.

## Tests

```bash
npm test                      # mobile app (Jest), from the repository root
npm test --workspace=api      # backend (Vitest)
```

| Area | Tests |
| --- | --- |
| Store selection (#13) | `store-selection/__tests__/store-api.test.ts`, `store-selection.test.tsx` |
| Scanner and camera | `barcode-scanning/__tests__/*` |
| Cart (#26) | `cart/__tests__/shopping-cart.test.tsx`, `cart-summary.test.ts` |

Manual device checks are listed in `barcode-scanning.md` (#19) and
`shopping-cart-testing.md` (#26).
