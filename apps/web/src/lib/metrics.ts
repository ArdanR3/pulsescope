import { z } from "zod";
import { normalizeRoutePattern } from "@pulsescope/sdk-node";
import type { Queryable } from "./db";
import { extractApiKeyPrefix, verifyApiKeyHash } from "./security";

const ALLOWED_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;

export const ingestEventSchema = z.object({
  method: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.enum(ALLOWED_METHODS)),
  routePattern: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .transform((v) => normalizeRoutePattern(v)),
  statusCode: z.number().int().min(100).max(599),
  latencyMs: z.number().finite().min(0).max(600_000),
  recordedAt: z.string().datetime({ offset: true }).optional(),
});

export const ingestBatchSchema = z.object({
  events: z.array(ingestEventSchema).min(1).max(100),
});

export type ValidatedIngestEvent = z.infer<typeof ingestEventSchema>;

export interface ServiceAuthRecord {
  id: string;
  name: string;
  api_key_hash: string;
}

export async function findServiceByApiKeyPrefix(
  db: Queryable,
  prefix: string
): Promise<ServiceAuthRecord | null> {
  const res = await db.query<ServiceAuthRecord>(
    "SELECT id, name, api_key_hash FROM services WHERE api_key_prefix = $1 LIMIT 1",
    [prefix]
  );
  return res.rows[0] ?? null;
}

/**
 * Single vectorized PostgreSQL UNNEST bulk insert for up to 100 telemetry events per batch.
 */
export async function insertRequestMetricsBatch(
  db: Queryable,
  serviceId: string,
  events: ValidatedIngestEvent[]
): Promise<number> {
  if (events.length === 0) return 0;

  const nowIso = new Date().toISOString();
  const methods: string[] = [];
  const routes: string[] = [];
  const statuses: number[] = [];
  const latencies: number[] = [];
  const timestamps: string[] = [];

  for (const ev of events) {
    methods.push(ev.method);
    routes.push(ev.routePattern);
    statuses.push(ev.statusCode);
    latencies.push(ev.latencyMs);
    timestamps.push(ev.recordedAt ?? nowIso);
  }

  const res = await db.query<{ inserted_count: string }>(
    `WITH inserted AS (
       INSERT INTO request_metrics (service_id, method, route_pattern, status_code, latency_ms, recorded_at)
       SELECT $1::uuid, m, r, s, l, t
       FROM UNNEST(
         $2::varchar[],
         $3::text[],
         $4::smallint[],
         $5::double precision[],
         $6::timestamptz[]
       ) AS batch(m, r, s, l, t)
       RETURNING 1
     )
     SELECT COUNT(*)::text AS inserted_count FROM inserted`,
    [serviceId, methods, routes, statuses, latencies, timestamps]
  );

  return Number(res.rows[0]?.inserted_count ?? "0");
}

export type MetricsWindow = "15m" | "1h" | "24h";

const WINDOW_INTERVALS: Record<MetricsWindow, string> = {
  "15m": "15 minutes",
  "1h": "1 hour",
  "24h": "24 hours",
};

export interface RoutePercentileRow {
  routePattern: string;
  method: string;
  totalRequests: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  errorRatePct: number;
}

interface RawPercentileRow {
  route_pattern: string;
  method: string;
  total_requests: string;
  avg_ms: string;
  p50_ms: string;
  p95_ms: string;
  p99_ms: string;
  error_rate_pct: string;
}

/**
 * Computes exact per-route p50, p95, p99 latency and 5xx error rate directly inside PostgreSQL
 * using percentile_cont so aggregation never loads raw rows into Node.js memory.
 */
export async function queryRoutePercentiles(
  db: Queryable,
  serviceId: string,
  window: MetricsWindow = "1h"
): Promise<RoutePercentileRow[]> {
  const intervalSql = WINDOW_INTERVALS[window];
  const res = await db.query<RawPercentileRow>(
    `SELECT
       route_pattern,
       method,
       COUNT(*)::text AS total_requests,
       ROUND(AVG(latency_ms)::numeric, 2)::text AS avg_ms,
       ROUND(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p50_ms,
       ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p95_ms,
       ROUND(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p99_ms,
       ROUND(100.0 * COUNT(*) FILTER (WHERE status_code >= 500) / COUNT(*), 2)::text AS error_rate_pct
     FROM request_metrics
     WHERE service_id = $1::uuid
       AND recorded_at >= NOW() - $2::interval
     GROUP BY route_pattern, method
     ORDER BY percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) DESC`,
    [serviceId, intervalSql]
  );

  return res.rows.map((row) => ({
    routePattern: row.route_pattern,
    method: row.method,
    totalRequests: Number(row.total_requests),
    avgMs: Number(row.avg_ms),
    p50Ms: Number(row.p50_ms),
    p95Ms: Number(row.p95_ms),
    p99Ms: Number(row.p99_ms),
    errorRatePct: Number(row.error_rate_pct),
  }));
}

export interface IngestOutcome {
  status: number;
  body: Record<string, unknown>;
}

export async function processIngestRequest(params: {
  apiKey: string | null;
  payload: unknown;
  findServiceByPrefix: (prefix: string) => Promise<ServiceAuthRecord | null>;
  insertBatch: (serviceId: string, events: ValidatedIngestEvent[]) => Promise<number>;
}): Promise<IngestOutcome> {
  const rawKey = params.apiKey?.trim() ?? "";
  if (rawKey.length < 16) {
    verifyApiKeyHash(rawKey, null);
    return { status: 401, body: { error: "Missing or invalid x-api-key header." } };
  }

  const prefix = extractApiKeyPrefix(rawKey);
  const service = await params.findServiceByPrefix(prefix);
  const valid = verifyApiKeyHash(rawKey, service?.api_key_hash);
  if (!valid || !service) {
    return { status: 401, body: { error: "Invalid API key." } };
  }

  const parsed = ingestBatchSchema.safeParse(params.payload);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: "Invalid telemetry batch payload.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    };
  }

  const accepted = await params.insertBatch(service.id, parsed.data.events);
  return {
    status: 202,
    body: {
      accepted,
      serviceId: service.id,
      serviceName: service.name,
    },
  };
}
