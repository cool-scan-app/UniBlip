# Session and server cart: plan

Suggestions for where the mobile app creates a session, and how the API creates a cart and adds a scanned product in one request. Nothing here is implemented yet.

## Background

- `POST /api/v1/session` creates an anonymous session and returns `{ token, expiresAt }`. The token is only returned once.
- Routes that need a session use the `requireSession` middleware, which reads `Authorization: Bearer <token>`, extends the expiry and puts the session in `c.get('session')`.
- A session expires 30 minutes after it was last used (`SESSION_TTL_MS`). Deleting a session also deletes its carts.
- `Cart` is unique per `(sessionId, storeId)`. One session covers the whole app run and has one cart per store, which matches the per-store carts in the mobile app.

## Mobile: when to call `POST /session`

Chosen approach: **create the session lazily, on the first write to the cart**.

- A session module in the mobile app (for example `features/session/session-client.ts`, and a `SessionProvider` placed outside `CartProvider` in `_layout.tsx`) exposes:
  - `ensureSession()`: returns the token it already has, or calls `POST /session` once. Two quick scans share the same in-flight request, so they don't create two sessions.
  - `authedFetch()`: adds `Authorization: Bearer <token>`. On a `401` it calls `ensureSession()` again and retries once.
- The cart gateway (`features/cart/cart-gateway.tsx`) calls these when a product is scanned.
- No session is created for users who only browse stores.

Optional additions:

- **Keep the token between app starts** with `expo-secure-store` (not installed yet: `npx expo install expo-secure-store`). It doesn't work on web, so it needs a fallback there (`localStorage` or memory). On start-up, check the stored token with `GET /session`: `200` means it's still valid; `401` means create a new session and overwrite the stored token.
- **Keep-alive:** call `GET /session` when the app comes back to the foreground (React Native's `AppState` reports this).
- **Replaced session:** a new session starts with an empty server cart. Decide whether the app clears its local cart or adds the items again.

## API: scan a product into the cart in one request

### Endpoint

| Endpoint | Method | Auth | Body | Responses |
| :-- | :--: | :--: | :-- | :-- |
| `/stores/:storeId/cart/items` | POST | `requireSession` | `{ "barcode": string }` | `200 { product, quantity }`, `400` bad input, `401` no or expired session, `404` product not in this store, `500` error |

The cart is found from the session plus `storeId`, so the client never sends a `cartId`. This also stops one session from writing to another session's cart.

### Rules for the layers

- **Controller:** reads the request and the session, calls the service, and turns the result into a status code. It never sees the transaction.
- **Service:** holds the business rules and is the only layer that calls `db.transaction(...)`.
- **Repository:** runs one query on the handle it is given (`q`), which is `db` by default and the `tx` handle inside a transaction.
- Inside a repository, build queries with `db.sql` or `db.raw` as before, but **run them with `q.query(...)` or `q.orm...`**. A leftover `db.query(...)` silently runs outside the transaction.

### Shared type

`src/types/db.ts`

```ts
import type { db } from '../prisma/db';

/** Either the client (`db`) or the handle passed into `db.transaction(async (tx) => ...)`. */
export type Queryable = Pick<typeof db, 'orm' | 'sql' | 'raw' | 'query'>;
```

Check that `tx` type-checks against this. If it doesn't, use the `PostgresQueryMembers` type from `@prisma/orm-postgres` instead.

### Functions

| Layer | File | Function | Status | What it does |
| :-- | :-- | :-- | :-- | :-- |
| Repository | `repositories/storeProductRepository.ts` | `getStoreProductByBarcode(storeId, barcode, q = db)` | exists, add `q` | Looks up the product by barcode in this store |
| Repository | `repositories/cartRepository.ts` | `findOrCreateCart(sessionId, storeId, q = db)` | new | `Cart.upsert({ create: { id: UUID(), sessionId, storeId }, update: {}, conflictOn: { sessionId, storeId } })`; with `update: {}` an existing cart is returned unchanged |
| Repository | `repositories/cartItemRepository.ts` | `addCartItem(cartId, storeId, productId, q = db)` | exists, add `q` | Existing raw `INSERT … ON CONFLICT … quantity + 1` (the ORM's `update` can't express `+ 1`) |
| Service | `services/cartService.ts` | `scanProduct(sessionId, storeId, barcode)` | new | Runs the lookup, then the get-or-create cart, then the add-item, all in one `db.transaction` |
| Controller | `controllers/cartController.ts` | `scanProduct(c)` | new | Validates input, calls the service, maps the result to 200/404/500 |
| Route | `app.ts` | `api.post('/stores/:storeId/cart/items', requireSession, cartController.scanProduct)` | new | |

### Service sketch

```ts
const scanProduct = (sessionId: string, storeId: string, barcode: string) =>
    db.transaction(async (tx) => {
        const product = await storeProductRepository.getStoreProductByBarcode(storeId, barcode, tx);
        if (!product) return { status: 'not-found' } as const;   // stop before creating a cart

        const cart = await cartRepository.findOrCreateCart(sessionId, storeId, tx);
        const item = await cartItemRepository.addCartItem(cart.id, storeId, product.id, tx);
        return { status: 'added', product, quantity: item.quantity } as const;
    });
```

If anything throws, the transaction is rolled back, so the database never ends up with an empty cart or a half-added item.

### Controller sketch

```ts
const scanProduct = async (c: Context<AppEnv>) => {
    const storeId = c.req.param('storeId');
    const { barcode } = await c.req.json();
    const session = c.get('session');
    // missing storeId/barcode   → 400
    // cartService.scanProduct(session.id, storeId, barcode)
    // 'not-found'               → 404
    // 'added'                   → 200 { product, quantity }
    // caught error              → 500
};
```

## Follow-ups

- Change `DELETE /cart/items` the same way: find the cart from the session plus `storeId`, and stop taking `cartId` in the body.
- Mobile: the scanner currently calls `GET /stores/:storeId/products/barcode/:barcode` and then `gateway.addScannedProduct`. With the new endpoint, the gateway can make one `POST` and use the product and quantity that come back.
- Tests: scanning an unknown barcode returns `404` **and creates no `carts` row**; scanning the same barcode twice gives `quantity: 2`; a missing or expired token returns `401`.
- Alternative, not chosen: do the whole thing in one raw SQL statement with CTEs. It needs one round trip, but it creates a cart even when the barcode is unknown.
