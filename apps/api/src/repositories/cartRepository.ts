import { db } from '../prisma/db';
import type { Queryable } from '../types/db';
import { v4 as UUID } from 'uuid';

const findOrCreateCart = async (sessionId: string, storeId: string, q: Queryable = db) => {
    const cart = await q.orm.public.Cart
    .upsert({
        create: {
            id: UUID(),
            sessionId,
            storeId,
        },
        update: {},
        conflictOn: {sessionId, storeId},
    })

    return cart;
}

const findCart = async (sessionId: string, storeId: string, q: Queryable = db) => {
    const cart = await q.orm.public.Cart
    .where({ sessionId, storeId })
    .first()
    
    return cart;
}

export { findOrCreateCart, findCart };