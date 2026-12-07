import * as cartItemRepository from '../repositories/cartItemRepository';

const addCartItem = async (cartId: string, storeId: string, productId: string) => {
    const cartItem = await cartItemRepository.addCartItem(cartId, storeId, productId);
    return cartItem;
}

const removeCartItem = async (cartId: string, productId: string) => {
    const cartItem = await cartItemRepository.removeCartItem(cartId, productId);
    return cartItem;
}

export { addCartItem, removeCartItem };