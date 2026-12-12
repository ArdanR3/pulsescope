import { cookies } from "next/headers";
import Link from "next/link";
import { isAdminAuthRequired } from "@/lib/adminAuth";
import { getDbPool } from "@/lib/db";
import {
  queryGlobalStatusDistribution,
  queryGlobalTimeSeries,
  queryIncidentsList,
  queryServicesOverview,
  querySlowestRoutesGlobal,
  type GlobalSlowRouteItem,
  type GlobalStatusDistribution,
  type IncidentListItem,
  type LatencySeriesPoint,
  type ServiceOverviewItem,
} from "@/lib/dashboard";
import {
  DEMO_COOKIE_NAME,
  getDemoGlobalTimeSeries,
  getDemoIncidentsList,
  getDemoServicesOverview,
  getDemoSlowestRoutes,
  getDemoStatusDistribution,
  shouldAutoUseDemoMode,
} from "@/lib/demoData";
import { formatMs, formatPct, formatTimestampShort } from "@/lib/format";
import { DashboardAnalyticsCharts } from "@/components/DashboardAnalyticsCharts";
import { DashboardHeaderAction } from "@/components/DashboardHeaderAction";
import {
  DatabaseErrorState,
  DemoModeBanner,
  SdkQuickstartEmptyState,
} from "@/components/States";
import { ServiceStatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function DashboardOverviewPage() {
  let services: ServiceOverviewItem[] = [];
  let globalSeries: LatencySeriesPoint[] = [];
  let slowRoutes: GlobalSlowRouteItem[] = [];
  let statusDist: GlobalStatusDistribution = {
    totalRequests: 0,
    ok200Count: 0,
    ok200Pct: 0,
    other2xx3xxCount: 0,
    other2xx3xxPct: 0,
    err5xxCount: 0,
    err5xxPct: 0,
  };
  let openIncidents: IncidentListItem[] = [];
  let dbError: string | null = null;
  let isDemoMode = false;

  if (shouldAutoUseDemoMode()) {
    isDemoMode = true;
    services = getDemoServicesOverview();
    globalSeries = getDemoGlobalTimeSeries();
    slowRoutes = getDemoSlowestRoutes();
    statusDist = getDemoStatusDistribution();
    openIncidents = getDemoIncidentsList({ status: "OPEN" });
  } else {
    try {
      const db = getDbPool();
      [services, globalSeries, slowRoutes, statusDist, openIncidents] =
        await Promise.all([
          queryServicesOverview(db),
          queryGlobalTimeSeries(db, "1h"),
          querySlowestRoutesGlobal(db, "1h", 8),
          queryGlobalStatusDistribution(db, "1h"),
          queryIncidentsList(db, { status: "OPEN", limit: 10 }),
        ]);
    } catch (error) {
      const cookieStore = await cookies();
      if (cookieStore.get(DEMO_COOKIE_NAME)?.value === "1") {
        isDemoMode = true;
        services = getDemoServicesOverview();
        globalSeries = getDemoGlobalTimeSeries();
        slowRoutes = getDemoSlowestRoutes();
        statusDist = getDemoStatusDistribution();
        openIncidents = getDemoIncidentsList({ status: "OPEN" });
      } else {
        dbError =
          error instanceof Error
            ? error.message
            : "Gagal terhubung ke database PostgreSQL.";
      }
    }
  }

  if (dbError) {
    return (
      <div className="section-stack">
        <div className="page-header">
          <div>
            <div className="eyebrow">OBSERVABILITY LIVE</div>
            <h1 className="page-title">
              Overview <span className="accent-word">Triase API.</span>
            </h1>
            <p className="page-subtitle">
              Status kesehatan layanan, tren latensi, throughput, dan distribusi status HTTP.
            </p>
          </div>
        </div>
        <DatabaseErrorState detail={dbError} />
      </div>
    );
  }

  const downServices = services.filter((s) => s.status === "DOWN");
  const slowServices = services.filter((s) => s.status === "SLOW");
  const attentionServices = [...downServices, ...slowServices];

  return (
    <div className="section-stack">
      {isDemoMode && <DemoModeBanner />}

      <div className="page-header">
        <div>
          <div className="eyebrow">
            {isDemoMode ? "MODE DEMO · DATA SIMULASI" : "OBSERVABILITY LIVE"}
          </div>
          <h1 className="page-title">
            Overview <span className="accent-word">Triase API.</span>
          </h1>
          <div className="summary-strip num">
            <span className="summary-chip">{services.length} layanan dipantau</span>
            <span className="summary-chip">{attentionServices.length} perlu perhatian</span>
            <span className="summary-chip">{openIncidents.length} insiden aktif</span>
          </div>
        </div>

        <DashboardHeaderAction adminAuthRequired={isAdminAuthRequired()} />
      </div>

      {services.length === 0 ? (
        <section className="card">
          <SdkQuickstartEmptyState
            title="Belum ada layanan API yang dipantau"
            description="Klik Tambah Target untuk membuka wizard konfigurasi dan mendapatkan API key, lalu pasang 5 baris SDK berikut di backend Express atau Next.js Anda."
          />
        </section>
      ) : (
        <>
          {attentionServices.length > 0 && (
            <section
              className={`triage-alert-banner ${
                downServices.length === 0 ? "is-slow-only" : ""
              }`}
              aria-label="Layanan yang memerlukan penanganan segera"
            >
              <h2 className="triage-alert-title">
                {downServices.length > 0
                  ? `${downServices.length} layanan sedang DOWN dan ${slowServices.length} layanan melewati ambang latensi`
                  : `${slowServices.length} layanan melewati ambang latensi p95`}
              </h2>
              <ul className="triage-list">
                {attentionServices.map((svc) => (
                  <li key={svc.id} className="triage-item">
                    <div className="triage-item-main">
                      <ServiceStatusBadge status={svc.status} />
                      <div>
                        <Link href={`/services/${svc.id}`} className="cell-primary">
                          {svc.name}
                        </Link>
                        <span className="cell-secondary num">
                          p95 1j: {formatMs(svc.p95Ms1h)} · ambang {svc.latencyThresholdMs} ms ·
                          uptime 24j: {formatPct(svc.uptime24hPct)}
                        </span>
                      </div>
                    </div>
                    <Link href={`/services/${svc.id}`} className="btn btn-compact">
                      Periksa Detail <span aria-hidden="true">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 1. Tabel Status Layanan (Triase) */}
          <section className="card" aria-label="Status semua layanan">
            <div className="card-header">
              <div>
                <h2 className="card-title">Status Layanan (Triase)</h2>
                <p className="card-caption">
                  Layanan DOWN dan SLOW diprioritaskan paling atas beserta p95, p99, dan uptime 24 jam.
                </p>
              </div>
              <Link href="/incidents" className="btn btn-compact">
                Log Insiden ({openIncidents.length} aktif)
              </Link>
            </div>

            <table className="data-table">
              <thead>
                <tr>
                  <th>Layanan</th>
                  <th>Status</th>
                  <th className="align-right">Uptime 24J</th>
                  <th className="align-right">P95 (1J)</th>
                  <th className="align-right">P99 (1J)</th>
                  <th className="align-right">Error 5xx</th>
                  <th className="align-right">Cek Terakhir</th>
                  <th className="align-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {services.map((svc) => (
                  <tr key={svc.id}>
                    <td data-primary="true">
                      <Link href={`/services/${svc.id}`} className="cell-primary">
                        {svc.name}
                      </Link>
                      <span className="cell-secondary mono">
                        {svc.baseUrl}
                        {svc.healthPath}
                      </span>
                    </td>
                    <td data-label="Status">
                      <ServiceStatusBadge status={svc.status} />
                    </td>
                    <td data-label="Uptime 24J" className="align-right num">
                      {formatPct(svc.uptime24hPct)}
                    </td>
                    <td
                      data-label="P95 (1J)"
                      className="align-right num"
                      style={{
                        fontWeight: 700,
                        color:
                          svc.p95Ms1h !== null && svc.p95Ms1h > svc.latencyThresholdMs
                            ? "var(--status-slow-ink)"
                            : "var(--ink-primary)",
                      }}
                    >
                      {formatMs(svc.p95Ms1h)}
                    </td>
                    <td
                      data-label="P99 (1J)"
                      className="align-right num"
                      style={{ fontWeight: 650 }}
                    >
                      {formatMs(svc.p99Ms1h)}
                    </td>
                    <td
                      data-label="Error 5xx"
                      className="align-right num"
                      style={{
                        color:
                          svc.errorRate5xx1h !== null && svc.errorRate5xx1h > 0
                            ? "var(--status-down-ink)"
                            : "var(--ink-secondary)",
                        fontWeight:
                          svc.errorRate5xx1h !== null && svc.errorRate5xx1h > 0 ? 700 : 400,
                      }}
                    >
                      {formatPct(svc.errorRate5xx1h)}
                    </td>
                    <td data-label="Cek Terakhir" className="align-right num">
                      {formatTimestampShort(svc.latestCheckedAt)}
                    </td>
                    <td data-label="Aksi" className="align-right">
                      <Link href={`/services/${svc.id}`} className="btn btn-compact">
                        Detail
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* 2–5. Empat Grafik Observability Custom SVG */}
          <DashboardAnalyticsCharts
            series={globalSeries}
            slowRoutes={slowRoutes}
            statusDist={statusDist}
          />
        </>
      )}
    </div>
  );
}
