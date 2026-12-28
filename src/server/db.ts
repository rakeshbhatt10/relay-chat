import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const shared = globalThis as typeof globalThis & { relayPool?: Pool };
export const pool = (shared.relayPool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  connectionTimeoutMillis: 5000,
}));
export const db = drizzle(pool);
