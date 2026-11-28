import { db } from '../prisma/db';

const addCartItem = async (cartId: string, storeId: string, productId: string ) => {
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

    const result = await db.query(query);

    return result[0];
}
