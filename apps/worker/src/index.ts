import "dotenv/config";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { PgWorkerRepository } from "./repository.js";
import { PulseScopeWorker } from "./scheduler.js";

export const WORKER_NAME = "pulsescope-health-worker";

export * from "./healthChecker.js";
export * from "./incidentEvaluator.js";
export * from "./notifier.js";
export * from "./repository.js";
export * from "./scheduler.js";

export function getWorkerConfig() {
  return {
    name: WORKER_NAME,
    databaseConfigured: Boolean(process.env.DATABASE_URL),
    allowLocalTargets:
      process.env.NODE_ENV === "development" &&
      process.env.ALLOW_LOCAL_TARGETS === "true",
    tickIntervalMs: Number(process.env.WORKER_TICK_INTERVAL_MS ?? 5000),
  };
}

export async function runWorkerProcess(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured for pulsescope worker.");
  }

  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  const repository = new PgWorkerRepository(pool);
  const config = getWorkerConfig();
  const worker = new PulseScopeWorker({
    repository,
    tickIntervalMs: Number.isFinite(config.tickIntervalMs)
      ? Math.max(1000, config.tickIntervalMs)
      : 5000,
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[pulsescope-worker] Received ${signal}. Shutting down gracefully...`);
    try {
      await worker.stop();
      await pool.end();
      console.log("[pulsescope-worker] Shutdown complete.");
      process.exit(0);
    } catch (error) {
      console.error("[pulsescope-worker] Error during shutdown:", error);
      process.exit(1);
    }
  };

  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  worker.start();
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runWorkerProcess().catch((error) => {
    console.error("[pulsescope-worker] Fatal startup error:", error);
    process.exit(1);
  });
}
