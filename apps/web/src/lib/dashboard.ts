import crypto from "node:crypto";
import { z } from "zod";
import {
  extractApiKeyPrefix,
  hashApiKey,
  validateAlertWebhookUrl,
  validateMonitorTargetDns,
  type SsrfPolicyOptions,
} from "@pulsescope/shared";
import type { Queryable } from "./db";
import {
  queryRoutePercentiles,
  type MetricsWindow,
  type RoutePercentileRow,
} from "./metrics";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type ServiceHealthStatus = "DOWN" | "SLOW" | "UP" | "UNKNOWN";

export interface ServiceOverviewItem {
  id: string;
  name: string;
  baseUrl: string;
  healthPath: string;
  apiKeyPrefix: string;
  hasWebhook: boolean;
  checkIntervalSec: number;
  latencyThresholdMs: number;
  status: ServiceHealthStatus;
  uptime24hPct: number | null;
  totalChecks24h: number;
  latestCheckUp: boolean | null;
  latestCheckStatus: number | null;
  latestCheckMs: number | null;
  latestCheckedAt: string | null;
  p50Ms1h: number | null;
  p95Ms1h: number | null;
  p99Ms1h: number | null;
  errorRate5xx1h: number | null;
  totalRequests1h: number;
  openIncidentCount: number;
  createdAt: string;
}

export interface GlobalSlowRouteItem extends RoutePercentileRow {
  serviceId: string;
  serviceName: string;
}

export interface LatencySeriesPoint {
  bucketAt: string;
  totalRequests: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  errorRatePct: number;
}

export interface GlobalStatusDistribution {
  totalRequests: number;
  ok200Count: number;
  ok200Pct: number;
  other2xx3xxCount: number;
  other2xx3xxPct: number;
  err5xxCount: number;
  err5xxPct: number;
}

export interface HealthCheckHistoryItem {
  id: number;
  isUp: boolean;
  httpStatus: number | null;
  responseMs: number;
  errorMessage: string | null;
  checkedAt: string;
}

export interface IncidentListItem {
  id: string;
  serviceId: string;
  serviceName: string;
  ruleType: "SERVICE_DOWN" | "SLOW_LATENCY";
  status: "OPEN" | "RESOLVED";
  summary: string;
  openedAt: string;
  resolvedAt: string | null;
  lastNotifiedAt: string;
  downtimeMs: number;
  downtimeFormatted: string;
}

export interface ServiceDetailPayload {
  service: ServiceOverviewItem;
  range: MetricsWindow;
  series: LatencySeriesPoint[];
  routes: RoutePercentileRow[];
  recentChecks: HealthCheckHistoryItem[];
  incidents: IncidentListItem[];
}

export const createServiceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama layanan minimal 2 karakter.")
    .max(80, "Nama layanan maksimal 80 karakter."),
  baseUrl: z.string().trim().url("Format Base URL tidak valid."),
  healthPath: z
    .string()
    .trim()
    .min(1, "Health path wajib diisi.")
    .max(160, "Health path maksimal 160 karakter.")
    .default("/api/health")
    .transform((v) => (v.startsWith("/") ? v : `/${v}`)),
  alertWebhookUrl: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  checkIntervalSec: z.coerce
    .number()
    .int("Interval cek harus bilangan bulat.")
    .min(10, "Interval cek minimal 10 detik.")
    .max(3600, "Interval cek maksimal 3600 detik.")
    .default(30),
  latencyThresholdMs: z.coerce
    .number()
    .int("Ambang latensi harus bilangan bulat.")
    .min(50, "Ambang latensi minimal 50 ms.")
    .max(60000, "Ambang latensi maksimal 60000 ms.")
    .default(500),
});

export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const testPingSchema = z.object({
  baseUrl: z.string().trim().url("Format Base URL tidak valid."),
  healthPath: z
    .string()
    .trim()
    .default("/api/health")
    .transform((v) => (!v ? "/api/health" : v.startsWith("/") ? v : `/${v}`)),
});

export function isValidUuid(id: string): boolean {
  return UUID_RE.test(id);
}

export function parseMetricsRange(raw: string | null | undefined): MetricsWindow {
  if (raw === "15m" || raw === "1h" || raw === "24h") {
    return raw;
  }
  return "1h";
}

export function generateServiceApiKey(): {
  rawKey: string;
  prefix: string;
  hash: string;
} {
  const rawKey = `ps_live_${crypto.randomBytes(24).toString("hex")}`;
  return {
    rawKey,
    prefix: extractApiKeyPrefix(rawKey),
    hash: hashApiKey(rawKey),
  };
}

export function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}d`;
  }

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}h`);
  if (hours > 0) parts.push(`${hours}j`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 && days === 0) parts.push(`${seconds}d`);

  return parts.join(" ");
}

export function deriveServiceStatus(params: {
  latestCheckUp: boolean | null;
  p95Ms: number | null;
  latencyThresholdMs: number;
  hasOpenDownIncident: boolean;
  hasOpenSlowIncident: boolean;
}): ServiceHealthStatus {
  if (params.hasOpenDownIncident || params.latestCheckUp === false) {
    return "DOWN";
  }
  if (
    params.hasOpenSlowIncident ||
    (params.p95Ms !== null && params.p95Ms > params.latencyThresholdMs)
  ) {
    return "SLOW";
  }
  if (params.latestCheckUp === true || params.p95Ms !== null) {
    return "UP";
  }
  return "UNKNOWN";
}

const STATUS_SEVERITY_ORDER: Record<ServiceHealthStatus, number> = {
  DOWN: 0,
  SLOW: 1,
  UNKNOWN: 2,
  UP: 3,
};

export function sortServicesForTriage(
  services: ServiceOverviewItem[]
): ServiceOverviewItem[] {
  return [...services].sort((a, b) => {
    const severityDiff =
      STATUS_SEVERITY_ORDER[a.status] - STATUS_SEVERITY_ORDER[b.status];
    if (severityDiff !== 0) return severityDiff;

    const p95Diff = (b.p95Ms1h ?? -1) - (a.p95Ms1h ?? -1);
    if (p95Diff !== 0) return p95Diff;

    return a.name.localeCompare(b.name);
  });
}

export interface DirectPingOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  ssrfOptions?: SsrfPolicyOptions;
  dnsLookup?: (hostname: string) => Promise<Array<{ address: string }>>;
  fetchFn?: typeof fetch;
}

export interface DirectPingResult {
  ok: boolean;
  isUp: boolean;
  httpStatus: number | null;
  responseMs: number;
  errorMessage: string | null;
  blockedBySsrf: boolean;
  targetUrl: string;
}

export async function executeSsrfSafePing(
  baseUrl: string,
  healthPath: string,
  options: DirectPingOptions = {}
): Promise<DirectPingResult> {
  const trimmedBase = baseUrl.trim().replace(/\/+$/, "");
  const normalizedPath = healthPath.startsWith("/") ? healthPath : `/${healthPath}`;
  const initialUrl = `${trimmedBase}${normalizedPath}`;
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxRedirects = options.maxRedirects ?? 3;
  const fetchFn = options.fetchFn ?? fetch;
  const startedAt = performance.now();

  const initialValidation = await validateMonitorTargetDns(
    initialUrl,
    options.ssrfOptions,
    options.dnsLookup
  );

  if (!initialValidation.ok) {
    return {
      ok: false,
      isUp: false,
      httpStatus: null,
      responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
      errorMessage: `Diblokir kebijakan SSRF: ${initialValidation.reason}`,
      blockedBySsrf: true,
      targetUrl: initialUrl,
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let currentUrl = initialValidation.url.toString();
  let redirects = 0;

  try {
    while (true) {
      const response = await fetchFn(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "PulseScope-LiveCheck/0.1",
          accept: "application/json, text/plain;q=0.9, */*;q=0.5",
        },
      });

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel?.().catch(() => {});

        if (!location) {
          return {
            ok: false,
            isUp: false,
            httpStatus: response.status,
            responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
            errorMessage: `Redirect HTTP ${response.status} tidak memiliki header Location.`,
            blockedBySsrf: false,
            targetUrl: currentUrl,
          };
        }

        if (redirects >= maxRedirects) {
          return {
            ok: false,
            isUp: false,
            httpStatus: response.status,
            responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
            errorMessage: `Terlalu banyak redirect (maksimal ${maxRedirects}).`,
            blockedBySsrf: false,
            targetUrl: currentUrl,
          };
        }

        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return {
            ok: false,
            isUp: false,
            httpStatus: response.status,
            responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
            errorMessage: "Diblokir kebijakan SSRF: URL redirect tidak valid.",
            blockedBySsrf: true,
            targetUrl: currentUrl,
          };
        }

        const nextValidation = await validateMonitorTargetDns(
          nextUrl,
          options.ssrfOptions,
          options.dnsLookup
        );

        if (!nextValidation.ok) {
          return {
            ok: false,
            isUp: false,
            httpStatus: response.status,
            responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
            errorMessage: `Redirect diblokir kebijakan SSRF: ${nextValidation.reason}`,
            blockedBySsrf: true,
            targetUrl: nextUrl,
          };
        }

        currentUrl = nextValidation.url.toString();
        redirects += 1;
        continue;
      }

      await response.body?.cancel?.().catch(() => {});
      const isUp = response.status >= 200 && response.status < 300;
      const responseMs = Math.max(
        0,
        Math.round((performance.now() - startedAt) * 100) / 100
      );

      return {
        ok: true,
        isUp,
        httpStatus: response.status,
        responseMs,
        errorMessage: isUp ? null : `Target mengembalikan status HTTP ${response.status}.`,
        blockedBySsrf: false,
        targetUrl: currentUrl,
      };
    }
  } catch (error) {
    const isAbort =
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "TimeoutError");

    return {
      ok: false,
      isUp: false,
      httpStatus: null,
      responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
      errorMessage: isAbort
        ? `Koneksi melewati batas waktu ${timeoutMs} ms.`
        : error instanceof Error
          ? error.message
          : "Gagal menghubungi target.",
      blockedBySsrf: false,
      targetUrl: currentUrl,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

interface RawServiceRow {
  id: string;
  name: string;
  base_url: string;
  health_path: string;
  api_key_prefix: string;
  alert_webhook_url: string | null;
  check_interval_sec: number;
  latency_threshold_ms: number;
  created_at: Date | string;
}

interface RawHealthAggRow {
  service_id: string;
  total_checks_24h: string;
  up_checks_24h: string;
  latest_is_up: boolean | null;
  latest_http_status: number | null;
  latest_response_ms: number | null;
  latest_checked_at: Date | string | null;
}

interface RawMetricAggRow {
  service_id: string;
  total_requests: string;
  p50_ms: string | null;
  p95_ms: string | null;
  p99_ms: string | null;
  error_rate_pct: string | null;
}

interface RawOpenIncidentAggRow {
  service_id: string;
  open_count: string;
  has_down: boolean;
  has_slow: boolean;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export async function queryServicesOverview(
  db: Queryable
): Promise<ServiceOverviewItem[]> {
  const [servicesRes, healthRes, metricsRes, incidentsRes] = await Promise.all([
    db.query<RawServiceRow>(
      `SELECT
         id,
         name,
         base_url,
         health_path,
         api_key_prefix,
         alert_webhook_url,
         check_interval_sec,
         latency_threshold_ms,
         created_at
       FROM services
       ORDER BY created_at DESC`
    ),
    db.query<RawHealthAggRow>(
      `WITH agg AS (
         SELECT
           service_id,
           COUNT(*)::text AS total_checks_24h,
           COUNT(*) FILTER (WHERE is_up)::text AS up_checks_24h
         FROM health_checks
         WHERE checked_at >= NOW() - INTERVAL '24 hours'
         GROUP BY service_id
       ),
       latest AS (
         SELECT DISTINCT ON (service_id)
           service_id,
           is_up AS latest_is_up,
           http_status AS latest_http_status,
           response_ms AS latest_response_ms,
           checked_at AS latest_checked_at
         FROM health_checks
         ORDER BY service_id, checked_at DESC
       )
       SELECT
         COALESCE(agg.service_id, latest.service_id) AS service_id,
         COALESCE(agg.total_checks_24h, '0') AS total_checks_24h,
         COALESCE(agg.up_checks_24h, '0') AS up_checks_24h,
         latest.latest_is_up,
         latest.latest_http_status,
         latest.latest_response_ms,
         latest.latest_checked_at
       FROM latest
       FULL OUTER JOIN agg ON agg.service_id = latest.service_id`
    ),
    db.query<RawMetricAggRow>(
      `SELECT
         service_id,
         COUNT(*)::text AS total_requests,
         ROUND(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p50_ms,
         ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p95_ms,
         ROUND(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p99_ms,
         ROUND(100.0 * COUNT(*) FILTER (WHERE status_code >= 500) / COUNT(*), 2)::text AS error_rate_pct
       FROM request_metrics
       WHERE recorded_at >= NOW() - INTERVAL '1 hour'
       GROUP BY service_id`
    ),
    db.query<RawOpenIncidentAggRow>(
      `SELECT
         service_id,
         COUNT(*)::text AS open_count,
         BOOL_OR(rule_type = 'SERVICE_DOWN') AS has_down,
         BOOL_OR(rule_type = 'SLOW_LATENCY') AS has_slow
       FROM alert_incidents
       WHERE status = 'OPEN'
       GROUP BY service_id`
    ),
  ]);

  const healthMap = new Map(healthRes.rows.map((r) => [r.service_id, r]));
  const metricMap = new Map(metricsRes.rows.map((r) => [r.service_id, r]));
  const incidentMap = new Map(incidentsRes.rows.map((r) => [r.service_id, r]));

  const items: ServiceOverviewItem[] = servicesRes.rows.map((svc) => {
    const health = healthMap.get(svc.id);
    const metric = metricMap.get(svc.id);
    const inc = incidentMap.get(svc.id);

    const totalChecks24h = Number(health?.total_checks_24h ?? "0");
    const upChecks24h = Number(health?.up_checks_24h ?? "0");
    const uptime24hPct =
      totalChecks24h > 0
        ? Math.round((upChecks24h / totalChecks24h) * 10000) / 100
        : null;

    const p95Ms1h = metric?.p95_ms != null ? Number(metric.p95_ms) : null;
    const latestCheckUp = health?.latest_is_up ?? null;

    const status = deriveServiceStatus({
      latestCheckUp,
      p95Ms: p95Ms1h,
      latencyThresholdMs: Number(svc.latency_threshold_ms),
      hasOpenDownIncident: Boolean(inc?.has_down),
      hasOpenSlowIncident: Boolean(inc?.has_slow),
    });

    return {
      id: svc.id,
      name: svc.name,
      baseUrl: svc.base_url,
      healthPath: svc.health_path,
      apiKeyPrefix: svc.api_key_prefix,
      hasWebhook: Boolean(svc.alert_webhook_url),
      checkIntervalSec: Number(svc.check_interval_sec),
      latencyThresholdMs: Number(svc.latency_threshold_ms),
      status,
      uptime24hPct,
      totalChecks24h,
      latestCheckUp,
      latestCheckStatus: health?.latest_http_status ?? null,
      latestCheckMs:
        health?.latest_response_ms != null
          ? Math.round(Number(health.latest_response_ms) * 100) / 100
          : null,
      latestCheckedAt: health?.latest_checked_at
        ? toIsoString(health.latest_checked_at)
        : null,
      p50Ms1h: metric?.p50_ms != null ? Number(metric.p50_ms) : null,
      p95Ms1h,
      p99Ms1h: metric?.p99_ms != null ? Number(metric.p99_ms) : null,
      errorRate5xx1h:
        metric?.error_rate_pct != null ? Number(metric.error_rate_pct) : null,
      totalRequests1h: Number(metric?.total_requests ?? "0"),
      openIncidentCount: Number(inc?.open_count ?? "0"),
      createdAt: toIsoString(svc.created_at),
    };
  });

  return sortServicesForTriage(items);
}

interface RawGlobalRouteRow {
  service_id: string;
  service_name: string;
  route_pattern: string;
  method: string;
  total_requests: string;
  avg_ms: string;
  p50_ms: string;
  p95_ms: string;
  p99_ms: string;
  error_rate_pct: string;
}

const RANGE_SQL_CONFIG: Record<
  MetricsWindow,
  { intervalSql: string; bucketSeconds: number }
> = {
  "15m": { intervalSql: "15 minutes", bucketSeconds: 60 },
  "1h": { intervalSql: "1 hour", bucketSeconds: 300 },
  "24h": { intervalSql: "24 hours", bucketSeconds: 3600 },
};

export async function querySlowestRoutesGlobal(
  db: Queryable,
  window: MetricsWindow = "1h",
  limit = 12
): Promise<GlobalSlowRouteItem[]> {
  const { intervalSql } = RANGE_SQL_CONFIG[window];
  const res = await db.query<RawGlobalRouteRow>(
    `SELECT
       rm.service_id,
       s.name AS service_name,
       rm.route_pattern,
       rm.method,
       COUNT(*)::text AS total_requests,
       ROUND(AVG(rm.latency_ms)::numeric, 2)::text AS avg_ms,
       ROUND(percentile_cont(0.50) WITHIN GROUP (ORDER BY rm.latency_ms)::numeric, 2)::text AS p50_ms,
       ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY rm.latency_ms)::numeric, 2)::text AS p95_ms,
       ROUND(percentile_cont(0.99) WITHIN GROUP (ORDER BY rm.latency_ms)::numeric, 2)::text AS p99_ms,
       ROUND(100.0 * COUNT(*) FILTER (WHERE rm.status_code >= 500) / COUNT(*), 2)::text AS error_rate_pct
     FROM request_metrics rm
     INNER JOIN services s ON s.id = rm.service_id
     WHERE rm.recorded_at >= NOW() - $1::interval
     GROUP BY rm.service_id, s.name, rm.route_pattern, rm.method
     ORDER BY percentile_cont(0.99) WITHIN GROUP (ORDER BY rm.latency_ms) DESC
     LIMIT $2`,
    [intervalSql, limit]
  );

  return res.rows.map((row) => ({
    serviceId: row.service_id,
    serviceName: row.service_name,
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

export async function queryGlobalTimeSeries(
  db: Queryable,
  window: MetricsWindow = "1h"
): Promise<LatencySeriesPoint[]> {
  const { intervalSql, bucketSeconds } = RANGE_SQL_CONFIG[window];
  const res = await db.query<RawTimeSeriesRow>(
    `SELECT
       to_timestamp(floor(extract(epoch from recorded_at) / $2) * $2) AS bucket_at,
       COUNT(*)::text AS total_requests,
       ROUND(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p50_ms,
       ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p95_ms,
       ROUND(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p99_ms,
       ROUND(100.0 * COUNT(*) FILTER (WHERE status_code >= 500) / COUNT(*), 2)::text AS error_rate_pct
     FROM request_metrics
     WHERE recorded_at >= NOW() - $1::interval
     GROUP BY bucket_at
     ORDER BY bucket_at ASC`,
    [intervalSql, bucketSeconds]
  );

  return res.rows.map((row) => ({
    bucketAt: toIsoString(row.bucket_at),
    totalRequests: Number(row.total_requests),
    p50Ms: Number(row.p50_ms),
    p95Ms: Number(row.p95_ms),
    p99Ms: Number(row.p99_ms),
    errorRatePct: Number(row.error_rate_pct),
  }));
}

interface RawStatusDistRow {
  total_requests: string;
  ok_200: string;
  other_2xx_3xx: string;
  err_5xx: string;
}

export async function queryGlobalStatusDistribution(
  db: Queryable,
  window: MetricsWindow = "1h"
): Promise<GlobalStatusDistribution> {
  const { intervalSql } = RANGE_SQL_CONFIG[window];
  const res = await db.query<RawStatusDistRow>(
    `SELECT
       COUNT(*)::text AS total_requests,
       COUNT(*) FILTER (WHERE status_code = 200)::text AS ok_200,
       COUNT(*) FILTER (WHERE status_code >= 201 AND status_code < 400)::text AS other_2xx_3xx,
       COUNT(*) FILTER (WHERE status_code >= 500)::text AS err_5xx
     FROM request_metrics
     WHERE recorded_at >= NOW() - $1::interval`,
    [intervalSql]
  );

  const row = res.rows[0];
  const totalRequests = Number(row?.total_requests ?? "0");
  const ok200Count = Number(row?.ok_200 ?? "0");
  const other2xx3xxCount = Number(row?.other_2xx_3xx ?? "0");
  const err5xxCount = Number(row?.err_5xx ?? "0");

  const toPct = (count: number) =>
    totalRequests > 0 ? Math.round((count / totalRequests) * 10000) / 100 : 0;

  return {
    totalRequests,
    ok200Count,
    ok200Pct: toPct(ok200Count),
    other2xx3xxCount,
    other2xx3xxPct: toPct(other2xx3xxCount),
    err5xxCount,
    err5xxPct: toPct(err5xxCount),
  };
}

interface RawTimeSeriesRow {
  bucket_at: Date | string;
  total_requests: string;
  p50_ms: string;
  p95_ms: string;
  p99_ms: string;
  error_rate_pct: string;
}

export async function queryServiceTimeSeries(
  db: Queryable,
  serviceId: string,
  window: MetricsWindow = "1h"
): Promise<LatencySeriesPoint[]> {
  const { intervalSql, bucketSeconds } = RANGE_SQL_CONFIG[window];
  const res = await db.query<RawTimeSeriesRow>(
    `SELECT
       to_timestamp(floor(extract(epoch from recorded_at) / $3) * $3) AS bucket_at,
       COUNT(*)::text AS total_requests,
       ROUND(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p50_ms,
       ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p95_ms,
       ROUND(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2)::text AS p99_ms,
       ROUND(100.0 * COUNT(*) FILTER (WHERE status_code >= 500) / COUNT(*), 2)::text AS error_rate_pct
     FROM request_metrics
     WHERE service_id = $1::uuid
       AND recorded_at >= NOW() - $2::interval
     GROUP BY bucket_at
     ORDER BY bucket_at ASC`,
    [serviceId, intervalSql, bucketSeconds]
  );

  return res.rows.map((row) => ({
    bucketAt: toIsoString(row.bucket_at),
    totalRequests: Number(row.total_requests),
    p50Ms: Number(row.p50_ms),
    p95Ms: Number(row.p95_ms),
    p99Ms: Number(row.p99_ms),
    errorRatePct: Number(row.error_rate_pct),
  }));
}

interface RawIncidentJoinRow {
  id: string;
  service_id: string;
  service_name: string;
  rule_type: "SERVICE_DOWN" | "SLOW_LATENCY";
  status: "OPEN" | "RESOLVED";
  summary: string;
  opened_at: Date | string;
  resolved_at: Date | string | null;
  last_notified_at: Date | string;
}

export async function queryIncidentsList(
  db: Queryable,
  filters: {
    status?: "OPEN" | "RESOLVED";
    serviceId?: string;
    limit?: number;
  } = {}
): Promise<IncidentListItem[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.status) {
    params.push(filters.status);
    clauses.push(`ai.status = $${params.length}`);
  }
  if (filters.serviceId) {
    params.push(filters.serviceId);
    clauses.push(`ai.service_id = $${params.length}::uuid`);
  }

  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  params.push(limit);

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

  const res = await db.query<RawIncidentJoinRow>(
    `SELECT
       ai.id,
       ai.service_id,
       s.name AS service_name,
       ai.rule_type,
       ai.status,
       ai.summary,
       ai.opened_at,
       ai.resolved_at,
       ai.last_notified_at
     FROM alert_incidents ai
     INNER JOIN services s ON s.id = ai.service_id
     ${whereSql}
     ORDER BY
       CASE WHEN ai.status = 'OPEN' THEN 0 ELSE 1 END,
       ai.opened_at DESC
     LIMIT $${params.length}`,
    params
  );

  const nowMs = Date.now();
  return res.rows.map((row) => {
    const openedAtIso = toIsoString(row.opened_at);
    const resolvedAtIso = row.resolved_at ? toIsoString(row.resolved_at) : null;
    const endMs = resolvedAtIso ? new Date(resolvedAtIso).getTime() : nowMs;
    const downtimeMs = Math.max(0, endMs - new Date(openedAtIso).getTime());

    return {
      id: row.id,
      serviceId: row.service_id,
      serviceName: row.service_name,
      ruleType: row.rule_type,
      status: row.status,
      summary: row.summary,
      openedAt: openedAtIso,
      resolvedAt: resolvedAtIso,
      lastNotifiedAt: toIsoString(row.last_notified_at),
      downtimeMs,
      downtimeFormatted: formatDurationMs(downtimeMs),
    };
  });
}

interface RawHealthHistoryRow {
  id: string;
  is_up: boolean;
  http_status: number | null;
  response_ms: number;
  error_message: string | null;
  checked_at: Date | string;
}

export async function queryServiceDetail(
  db: Queryable,
  serviceId: string,
  window: MetricsWindow = "1h"
): Promise<ServiceDetailPayload | null> {
  if (!isValidUuid(serviceId)) {
    return null;
  }

  const [services, series, routes, checksRes, incidents] = await Promise.all([
    queryServicesOverview(db),
    queryServiceTimeSeries(db, serviceId, window),
    queryRoutePercentiles(db, serviceId, window),
    db.query<RawHealthHistoryRow>(
      `SELECT id::text, is_up, http_status, response_ms, error_message, checked_at
       FROM health_checks
       WHERE service_id = $1::uuid
       ORDER BY checked_at DESC
       LIMIT 20`,
      [serviceId]
    ),
    queryIncidentsList(db, { serviceId, limit: 20 }),
  ]);

  const service = services.find((item) => item.id === serviceId);
  if (!service) {
    return null;
  }

  const recentChecks: HealthCheckHistoryItem[] = checksRes.rows.map((row) => ({
    id: Number(row.id),
    isUp: row.is_up,
    httpStatus: row.http_status,
    responseMs: Math.round(Number(row.response_ms) * 100) / 100,
    errorMessage: row.error_message,
    checkedAt: toIsoString(row.checked_at),
  }));

  return {
    service,
    range: window,
    series,
    routes,
    recentChecks,
    incidents,
  };
}

export type CreateServiceOutcome =
  | {
      ok: true;
      service: {
        id: string;
        name: string;
        baseUrl: string;
        healthPath: string;
        apiKeyPrefix: string;
        checkIntervalSec: number;
        latencyThresholdMs: number;
        hasWebhook: boolean;
        createdAt: string;
      };
      apiKey: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export async function createMonitoredService(
  db: Queryable,
  rawPayload: unknown,
  options: {
    ssrfOptions?: SsrfPolicyOptions;
    dnsLookup?: (hostname: string) => Promise<Array<{ address: string }>>;
  } = {}
): Promise<CreateServiceOutcome> {
  const parsed = createServiceSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "Data target layanan tidak valid.",
    };
  }

  const data = parsed.data;
  const targetValidation = await validateMonitorTargetDns(
    data.baseUrl,
    options.ssrfOptions,
    options.dnsLookup
  );
  if (!targetValidation.ok) {
    return {
      ok: false,
      status: 400,
      error: `Base URL ditolak kebijakan SSRF: ${targetValidation.reason}`,
    };
  }

  if (data.alertWebhookUrl) {
    const webhookValidation = validateAlertWebhookUrl(data.alertWebhookUrl);
    if (!webhookValidation.ok) {
      return {
        ok: false,
        status: 400,
        error: `Webhook alert ditolak: ${webhookValidation.reason}`,
      };
    }
  }

  const { rawKey, prefix, hash } = generateServiceApiKey();

  try {
    const res = await db.query<RawServiceRow>(
      `INSERT INTO services (
         name,
         base_url,
         health_path,
         api_key_prefix,
         api_key_hash,
         alert_webhook_url,
         check_interval_sec,
         latency_threshold_ms
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING
         id,
         name,
         base_url,
         health_path,
         api_key_prefix,
         alert_webhook_url,
         check_interval_sec,
         latency_threshold_ms,
         created_at`,
      [
        data.name,
        data.baseUrl.replace(/\/+$/, ""),
        data.healthPath,
        prefix,
        hash,
        data.alertWebhookUrl,
        data.checkIntervalSec,
        data.latencyThresholdMs,
      ]
    );

    const row = res.rows[0]!;
    return {
      ok: true,
      service: {
        id: row.id,
        name: row.name,
        baseUrl: row.base_url,
        healthPath: row.health_path,
        apiKeyPrefix: row.api_key_prefix,
        checkIntervalSec: Number(row.check_interval_sec),
        latencyThresholdMs: Number(row.latency_threshold_ms),
        hasWebhook: Boolean(row.alert_webhook_url),
        createdAt: toIsoString(row.created_at),
      },
      apiKey: rawKey,
    };
  } catch (err) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === "23505") {
      return {
        ok: false,
        status: 409,
        error: `Nama layanan "${data.name}" sudah terdaftar.`,
      };
    }
    throw err;
  }
}
