import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createScriptPool } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SQL_PATH = path.resolve(__dirname, "../sql/001_init.sql");

async function main(): Promise<void> {
  const pool = createScriptPool(true);
  try {
    const sql = await readFile(SQL_PATH, "utf8");
    await pool.query(sql);
    console.log("Migration completed cleanly: sql/001_init.sql");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
