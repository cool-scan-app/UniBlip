import type { db } from '../prisma/db';

export type Queryable = Pick<typeof db, 'orm' | 'sql' | 'raw' | 'query'>;