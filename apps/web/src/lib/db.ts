import { attachDatabasePool } from "@vercel/functions";
import { Pool, type QueryResult, type QueryResultRow } from "pg";

export interface Queryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[]
  ): Promise<QueryResult<T>>;
}

declare global {
  var __pulsescopePool: Pool | undefined;
}

export function getDbPool(): Pool {
  if (!globalThis.__pulsescopePool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not configured.");
    }
    globalThis.__pulsescopePool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    attachDatabasePool(globalThis.__pulsescopePool);
  }
  return globalThis.__pulsescopePool;
}
