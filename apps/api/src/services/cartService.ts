import * as cartRepository from '../repositories/cartRepository';
import * as productRepository from '../repositories/storeProductRepository';
import * as cartItemRepository from '../repositories/cartItemRepository';
import { db, type Tx } from '../prisma/db';

const scanProduct = (sessionId: string, storeId: string, barcode: string) => db.transaction(async (tx: Tx) => {
    const product = await productRepository.getStoreProductByBarcode(storeId, barcode, tx);
    if (!product) return null;

    const cart = await cartRepository.findOrCreateCart(sessionId, storeId, tx);
    const item = await cartItemRepository.addCartItem(cart.id, storeId, product.id, tx);

    return { status: 'added', product, quantity: item.quantity } as const
});

export { scanProduct }