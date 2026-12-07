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

    const removedItem = await q.orm.public.CartItem
        .where({ cartId, productId })
        .delete();
        
        return removedItem;
}

const updateItemQuantity = async (cartId: string, productId: string, quantity: number, q: Queryable = db) => {
    const updatedItem = await q.orm.public.CartItem
        .where({ cartId, productId })
        .update({ quantity });

    return updatedItem;
}


export { addCartItem, removeCartItem, updateItemQuantity };