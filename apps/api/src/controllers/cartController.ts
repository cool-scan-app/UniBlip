import { Context } from "hono";
import * as cartService from '../services/cartService';

const scanProduct = async (c: Context) => {
    const storeId = c.req.param('storeId');
    if (!storeId) {
        return c.json({ error: 'Store ID and barcode are required' }, 400);
    }
    
    try {
        const session = c.get('session');
        const { barcode } = await c.req.json();
        const result = await cartService.scanProduct(session.id, storeId, barcode);
        if (!result) {
            return c.json({ error: 'Product not found' }, 404);
        }
        return c.json(result);
    } catch (error) {
        return c.json({ error: 'An error occurred while scanning the product', details: error }, 500);
    }
}

const removeProduct = async (c: Context) => {
    const storeId = c.req.param('storeId');
    const productId = c.req.param('productId');
    if (!storeId || !productId) {
        return c.json({ error: 'Store ID and Product ID are required' }, 400);
    }

    try {
        const session = c.get('session');
        const result = await cartService.removeProduct(session.id, storeId, productId);
        if (!result) {
            return c.json({ error: 'Product not found in cart' }, 404);
        }
        return c.json(result);
    } catch (error) {
        return c.json({ error: 'An error occurred while removing the product', details: error }, 500);
    }
}

const updateProductQuantity = async (c: Context) => {
    const storeId = c.req.param('storeId');
    const productId = c.req.param('productId');
    if (!storeId || !productId) {
        return c.json({ error: 'Store ID and Product ID are required' }, 400);
    }

    try {
        const session = c.get('session');
        const { quantity } = await c.req.json();
        if (!(Number.isSafeInteger(quantity) && quantity >= 1)) return c.json({ status: 'invalid_quantity' , productId }, 400);
        
        const result = await cartService.updateProductQuantity(session.id, storeId, productId, quantity);
        
        if (!result) {
            return c.json({ error: 'Product not found in cart' }, 404);
        }
        return c.json(result);

    } catch (error) {
        return c.json({ error: 'An error occurred while updating the product quantity', details: error }, 500);
    }
}

export { scanProduct, removeProduct, updateProductQuantity };