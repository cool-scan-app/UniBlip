import { Context } from "hono";
import * as cartService from '../services/cartService';

const scanProduct = async (c: Context) => {
    const storeId = c.req.param('storeId');
    const { barcode } = await c.req.json();
    if (!storeId || !barcode) {
        return c.json({ error: 'Store ID and barcode are required' }, 400);
    }

    const session = c.get('session');

    try {
        const result = await cartService.scanProduct(session.id, storeId, barcode);
        if (!result) {
            return c.json({ error: 'Product not found' }, 404);
        }
        return c.json(result);
    } catch (error) {
        return c.json({ error: 'An error occurred while scanning the product', details: error }, 500);
    }
}

export { scanProduct };