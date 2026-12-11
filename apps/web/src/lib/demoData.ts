import type {
  GlobalSlowRouteItem,
  GlobalStatusDistribution,
  HealthCheckHistoryItem,
  IncidentListItem,
  LatencySeriesPoint,
  ServiceDetailPayload,
  ServiceOverviewItem,
} from "./dashboard";
import type { MetricsWindow, RoutePercentileRow } from "./metrics";

export const DEMO_COOKIE_NAME = "pulsescope_demo";

export function shouldAutoUseDemoMode(): boolean {
  return (
    !process.env.DATABASE_URL ||
    process.env.PULSESCOPE_DEMO_MODE === "true"
  );
}

export function hasDemoCookie(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  return cookieHeader
    .split(";")
    .some((part) => part.trim() === `${DEMO_COOKIE_NAME}=1`);
}

const DEMO_SVC_GITDAILY_ID = "10000000-0000-4000-8000-000000000002";

export function getDemoServicesOverview(): ServiceOverviewItem[] {
  const now = Date.now();
  return [
    {
      id: DEMO_SVC_GITDAILY_ID,
      name: "GitDaily AI",
      baseUrl: "https://gitdaily-ai.vercel.app",
      healthPath: "/api/health",
      apiKeyPrefix: "ps_live_demo_gda",
      hasWebhook: true,
      checkIntervalSec: 30,
      latencyThresholdMs: 500,
      status: "UP",
      uptime24hPct: 100.0,
      totalChecks24h: 288,
      latestCheckUp: true,
      latestCheckStatus: 200,
      latestCheckMs: 52.4,
      latestCheckedAt: new Date(now - 10_000).toISOString(),
      p50Ms1h: 38.6,
      p95Ms1h: 58.2,
      p99Ms1h: 83.8,
      errorRate5xx1h: 0.0,
      totalRequests1h: 27410,
      openIncidentCount: 0,
      createdAt: new Date(now - 20 * 86_400_000).toISOString(),
    },
  ];
}

export function getDemoGlobalTimeSeries(): LatencySeriesPoint[] {
  const now = Date.now();
  const points = [
    { req: 320, p50: 36.2, p95: 53.4, p99: 74.1 },
    { req: 295, p50: 33.8, p95: 49.2, p99: 68.4 },
    { req: 345, p50: 37.5, p95: 55.0, p99: 75.8 },
    { req: 310, p50: 34.4, p95: 50.1, p99: 67.9 },
    { req: 385, p50: 39.1, p95: 56.8, p99: 78.2 },
    { req: 365, p50: 41.0, p95: 60.4, p99: 81.9 },
    { req: 330, p50: 34.9, p95: 49.8, p99: 69.5 },
    { req: 375, p50: 38.4, p95: 55.6, p99: 77.3 },
    { req: 460, p50: 42.6, p95: 63.1, p99: 85.4 },
    { req: 485, p50: 40.2, p95: 61.5, p99: 83.8 },
    { req: 390, p50: 36.8, p95: 54.2, p99: 76.1 },
    { req: 415, p50: 38.6, p95: 58.2, p99: 83.8 },
  ];

  return points.map((pt, idx) => ({
    bucketAt: new Date(now - (points.length - 1 - idx) * 5 * 60_000).toISOString(),
    totalRequests: pt.req,
    p50Ms: pt.p50,
    p95Ms: pt.p95,
    p99Ms: pt.p99,
    errorRatePct: 0,
  }));
}

export function getDemoStatusDistribution(): GlobalStatusDistribution {
  return {
    totalRequests: 4475,
    ok200Count: 4468,
    ok200Pct: 99.84,
    other2xx3xxCount: 7,
    other2xx3xxPct: 0.16,
    err5xxCount: 0,
    err5xxPct: 0.0,
  };
}

export function getDemoSlowestRoutes(): GlobalSlowRouteItem[] {
  return [
    {
      serviceId: DEMO_SVC_GITDAILY_ID,
      serviceName: "GitDaily AI",
      method: "POST",
      routePattern: "/api/repos/:id/sync",
      totalRequests: 421,
      avgMs: 224.5,
      p50Ms: 185.0,
      p95Ms: 563.0,
      p99Ms: 609.0,
      errorRatePct: 0.0,
    },
    {
      serviceId: DEMO_SVC_GITDAILY_ID,
      serviceName: "GitDaily AI",
      method: "GET",
      routePattern: "/api/repos",
      totalRequests: 895,
      avgMs: 118.4,
      p50Ms: 88.2,
      p95Ms: 356.0,
      p99Ms: 401.0,
      errorRatePct: 0.0,
    },
    {
      serviceId: DEMO_SVC_GITDAILY_ID,
      serviceName: "GitDaily AI",
      method: "GET",
      routePattern: "/api/repos/:id/commits",
      totalRequests: 1241,
      avgMs: 24.6,
      p50Ms: 21.8,
      p95Ms: 32.0,
      p99Ms: 48.0,
      errorRatePct: 0.0,
    },
    {
      serviceId: DEMO_SVC_GITDAILY_ID,
      serviceName: "GitDaily AI",
      method: "POST",
      routePattern: "/api/auth/login",
      totalRequests: 184,
      avgMs: 10.4,
      p50Ms: 9.8,
      p95Ms: 12.0,
      p99Ms: 22.0,
      errorRatePct: 0.0,
    },
  ];
}

export function getDemoIncidentsList(filters?: {
  status?: "OPEN" | "RESOLVED";
  serviceId?: string;
}): IncidentListItem[] {
  const now = Date.now();
  const all: IncidentListItem[] = [
    {
      id: "20000000-0000-4000-8000-000000000003",
      serviceId: DEMO_SVC_GITDAILY_ID,
      serviceName: "GitDaily AI",
      ruleType: "SLOW_LATENCY",
      status: "RESOLVED",
      summary: "GitDaily AI p95 kembali normal di bawah ambang 500ms setelah 4m 15d.",
      openedAt: new Date(now - 45 * 60_000).toISOString(),
      resolvedAt: new Date(now - 40 * 60_000 - 45_000).toISOString(),
      lastNotifiedAt: new Date(now - 40 * 60_000 - 45_000).toISOString(),
      downtimeMs: 4 * 60_000 + 15_000,
      downtimeFormatted: "4m 15d",
    },
  ];

  return all.filter((item) => {
    if (filters?.status && item.status !== filters.status) return false;
    if (filters?.serviceId && item.serviceId !== filters.serviceId) return false;
    return true;
  });
}

export function getDemoServiceDetail(
  serviceId: string,
  range: MetricsWindow = "1h"
): ServiceDetailPayload | null {
  const services = getDemoServicesOverview();
  const service = services.find((s) => s.id === serviceId);
  if (!service) return null;

  const now = Date.now();
  const series = getDemoGlobalTimeSeries();
  const routes: RoutePercentileRow[] = getDemoSlowestRoutes()
    .filter((r) => r.serviceId === serviceId)
    .map(({ serviceId: _sid, serviceName: _sn, ...rest }) => rest);

  const recentChecks: HealthCheckHistoryItem[] = Array.from({ length: 6 }, (_, i) => ({
    id: i + 1,
    isUp: true,
    httpStatus: 200,
    responseMs: Math.round((49.5 + i * 3.2) * 10) / 10,
    errorMessage: null,
    checkedAt: new Date(now - (i + 1) * 30_000).toISOString(),
  }));

  return {
    service,
    range,
    series,
    routes,
    recentChecks,
    incidents: getDemoIncidentsList({ serviceId }),
  };
}
