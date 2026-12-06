import { db } from '../prisma/db';
import type { Queryable } from '../types/db';

const addCartItem = async (cartId: string, storeId: string, productId: string, q: Queryable = db) => {
    const query = await db.raw.sql`
        INSERT INTO "cart_items" ("cart_id", "store_id", "product_id")
        VALUES (${cartId}, ${storeId}, ${productId})
        ON CONFLICT ("cart_id", "product_id")
        DO UPDATE SET "quantity" = "cart_items"."quantity" + 1
        RETURNING "cart_id" AS "cartId", "store_id" AS "storeId", "product_id" AS "productId", "quantity"`
        .returnsRow({ 
            cartId: 'pg/text@1',
            storeId: 'pg/text@1',
            productId: 'pg/text@1',
            quantity: 'pg/int4@1'
         })
        .build();

    const result = await q.query(query);

    return result[0];
}

const removeCartItem = async (cartId: string, productId: string, q: Queryable = db) => {
    const query = await db.raw.sql`
        WITH updated AS (
            UPDATE "cart_items"
            SET "quantity" = "quantity" - 1
            WHERE "cart_id" = ${cartId} 
            AND "product_id" = ${productId} 
            AND "quantity" > 1
            RETURNING "cart_id", "store_id", "product_id", "quantity"
        ),
        deleted AS (
            DELETE FROM "cart_items"
            WHERE "cart_id" = ${cartId}
            AND "product_id" = ${productId}
            AND "quantity" <= 1
            RETURNING "cart_id", "store_id", "product_id"
        )
        SELECT "cart_id" AS "cartId", "store_id" AS "storeId", "product_id" AS "productId", "quantity"
        FROM updated
        UNION ALL
        SELECT "cart_id" AS "cartId", "store_id" AS "storeId", "product_id" AS "productId", 0
        FROM deleted;
        `
        .returnsRow({
            cartId: 'pg/text@1',
            storeId: 'pg/text@1',
            productId: 'pg/text@1',
            quantity: 'pg/int4@1'
        })
        .build();

    const result = await db.query(query);

    return result[0];
}


export { addCartItem, removeCartItem };