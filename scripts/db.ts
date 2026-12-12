import "dotenv/config";
import { Pool } from "pg";

export function createScriptPool(preferUnpooled = false): Pool {
  const connectionString = preferUnpooled
    ? process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
    : process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required. Copy .env.example to .env and configure it.");
  }
  return new Pool({ connectionString });
}
