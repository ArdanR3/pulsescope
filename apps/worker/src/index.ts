import "dotenv/config";

export const WORKER_NAME = "pulsescope-health-worker";

/**
 * Phase 3 entrypoint placeholder for scheduled health checks and anti-spam alert evaluation.
 */
export function getWorkerConfig() {
  return {
    name: WORKER_NAME,
    databaseConfigured: Boolean(process.env.DATABASE_URL),
    allowLocalTargets:
      process.env.NODE_ENV === "development" && process.env.ALLOW_LOCAL_TARGETS === "true",
  };
}
