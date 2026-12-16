import { drizzle as drizzleD1, type DrizzleD1Database } from 'drizzle-orm/d1';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import * as schema from './schema.js';

export type AppDatabase = BaseSQLiteDatabase<'sync' | 'async', unknown, typeof schema>;

export function createD1Database(d1: D1Database): DrizzleD1Database<typeof schema> {
  return drizzleD1(d1, { schema });
}

export { schema };
