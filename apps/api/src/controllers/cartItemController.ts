import { Context } from "hono";
import * as cartItemService from "../services/cartItemService";

const addCartItem = async (c: Context) => {
    const { cartId, storeId, productId } = await c.req.json();

    if (!cartId || !storeId || !productId) {
        return c.json({ error: 'Missing cartId, storeId, or productId in request body' }, 400);
    }

    try {
        const cartItem = await cartItemService.addCartItem(cartId, storeId, productId);
        
        if (!cartItem) {
            return c.json({ error: 'Failed to add item to cart' }, 500);
        }

        return c.json(cartItem);
        
    } catch (error) {
        console.error('Error adding cart item:', error);
        return c.json({ error: "Error adding item to cart" }, 500);
    }
}

const removeCartItem = async (c: Context) => {
    const { cartId, productId } = await c.req.json();

    if (!cartId || !productId) {
        return c.json({ error: 'Missing cartId or productId in request body' }, 400);
    }

    try {
        const cartItem = await cartItemService.removeCartItem(cartId, productId);
        
        if (!cartItem) {
            return c.json({ error: 'Cart item not found' }, 404);
        }
        
        return c.json(cartItem);

    } catch (error) {
        console.error('Error removing cart item:', error);
        return c.json({ error: "Error removing item from cart" }, 500);
    }
}

export { addCartItem, removeCartItem };