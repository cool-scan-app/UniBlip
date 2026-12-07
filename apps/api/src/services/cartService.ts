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

const removeProduct = (sessionId: string, storeId: string, productId: string) => db.transaction(async (tx: Tx) => {
    const cart = await cartRepository.findCart(sessionId, storeId, tx);
    if (!cart) return null;
    const item = await cartItemRepository.removeCartItem(cart.id, productId, tx);
    if (!item) return null;

    return { status: 'removed', productId, quantity: item.quantity } as const
});

const updateProductQuantity = (sessionId: string, storeId: string, productId: string, quantity: number) => db.transaction(async (tx: Tx) => {
    if (quantity <= 0) return { status: 'invalid_quantity' , productId };
    const cart = await cartRepository.findCart(sessionId, storeId, tx);
    if (!cart) return null;
    const updatedItem = await cartItemRepository.updateItemQuantity(cart.id, productId, quantity, tx);
    if (!updatedItem) return null;

    return { status: 'updated', productId, quantity: updatedItem.quantity } as const
});

export { scanProduct, removeProduct, updateProductQuantity }