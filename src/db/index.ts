import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;
const parsedMax = Number(process.env.DB_POOL_MAX);
const poolMax = Number.isInteger(parsedMax) && parsedMax >= 2 && parsedMax <= 50 ? parsedMax : 10;

// Giữ singleton connection pool trên globalThis ở cả dev lẫn production (tránh rò rỉ pool khi worker reload)
const globalForDb = globalThis as unknown as {
  __htSqlClient?: ReturnType<typeof postgres>;
};

// Hardening chống Slow-Query / Connection Pool Exhaustion DoS (CWE-400)
const sqlClient = connectionString
  ? (globalForDb.__htSqlClient ??
    postgres(connectionString, {
      max: poolMax,
      prepare: false,
      connect_timeout: 5,
      idle_timeout: 20,
      max_lifetime: 60 * 30,
      connection: {
        statement_timeout: 5000,
        lock_timeout: 3000,
      },
    }))
  : null;

if (sqlClient) {
  globalForDb.__htSqlClient = sqlClient;
}

export const sql = sqlClient;
export const db = sqlClient ? drizzle(sqlClient, { schema }) : null;
