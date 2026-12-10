import Link from "next/link";
import { getDbPool } from "@/lib/db";
import {
  queryIncidentsList,
  queryServicesOverview,
  querySlowestRoutesGlobal,
  type GlobalSlowRouteItem,
  type IncidentListItem,
  type ServiceOverviewItem,
} from "@/lib/dashboard";
import { formatMs, formatPct, formatTimestampShort } from "@/lib/format";
import { DatabaseErrorState, SdkQuickstartEmptyState } from "@/components/States";
import { ServiceStatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  let services: ServiceOverviewItem[] = [];
  let slowRoutes: GlobalSlowRouteItem[] = [];
  let openIncidents: IncidentListItem[] = [];
  let dbError: string | null = null;

  try {
    const db = getDbPool();
    [services, slowRoutes, openIncidents] = await Promise.all([
      queryServicesOverview(db),
      querySlowestRoutesGlobal(db, "1h", 12),
      queryIncidentsList(db, { status: "OPEN", limit: 10 }),
    ]);
  } catch (error) {
    dbError =
      error instanceof Error
        ? error.message
        : "Gagal terhubung ke database PostgreSQL.";
  }

  if (dbError) {
    return (
      <div className="section-stack">
        <div className="page-header">
          <div>
            <h1 className="page-title">Overview Triase API</h1>
            <p className="page-subtitle">
              Status kesehatan layanan, endpoint paling lambat, dan insiden aktif.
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
      <div className="page-header">
        <div>
          <h1 className="page-title">Overview Triase API</h1>
          <div className="summary-strip num">
            <span>{services.length} layanan dipantau</span>
            <span className="summary-divider" aria-hidden="true">
              /
            </span>
            <span>{attentionServices.length} perlu perhatian</span>
            <span className="summary-divider" aria-hidden="true">
              /
            </span>
            <span>{openIncidents.length} insiden aktif</span>
          </div>
        </div>

        <Link href="/settings" className="btn btn-primary">
          Tambah Target API
        </Link>
      </div>

      {services.length === 0 ? (
        <section className="card">
          <SdkQuickstartEmptyState
            title="Belum ada layanan API yang dipantau"
            description="Tambahkan target API pertama Anda di Pengaturan Target untuk mendapatkan API key, lalu pasang 5 baris SDK berikut di backend Express atau Next.js Anda."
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
                    <Link
                      href={`/services/${svc.id}`}
                      className="btn btn-compact"
                    >
                      Periksa Detail
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card" aria-label="Status semua layanan">
            <div className="card-header">
              <div>
                <h2 className="card-title">Status Layanan (Urutan Triase)</h2>
                <p className="card-caption">
                  Layanan DOWN dan SLOW selalu diprioritaskan di bagian atas daftar.
                </p>
              </div>
              <Link href="/incidents" className="btn btn-compact">
                Lihat Log Insiden ({openIncidents.length} aktif)
              </Link>
            </div>

            <table className="data-table">
              <thead>
                <tr>
                  <th>Layanan</th>
                  <th>Status</th>
                  <th className="align-right">Uptime 24j</th>
                  <th className="align-right">p95 (1j)</th>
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
                    <td data-label="Uptime 24j" className="align-right num">
                      {formatPct(svc.uptime24hPct)}
                    </td>
                    <td
                      data-label="p95 (1j)"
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

          <section className="card" aria-label="Rute dengan latensi tertinggi">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  Rute mana yang memiliki p95 dan p99 tertinggi dalam 1 jam terakhir?
                </h2>
                <p className="card-caption">
                  Agregasi lintas seluruh layanan untuk mempercepat pencarian bottleneck endpoint.
                </p>
              </div>
              <span className="card-caption num">{slowRoutes.length} rute teratas</span>
            </div>

            {slowRoutes.length === 0 ? (
              <SdkQuickstartEmptyState
                title="Belum ada metrik request masuk dalam 1 jam terakhir"
                description="Layanan sudah terdaftar, tetapi belum ada batch telemetri yang dikirim ke POST /api/ingest. Pasang SDK berikut agar grafik p50, p95, dan p99 mulai terisi."
                showSettingsCta={false}
              />
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Endpoint</th>
                    <th>Layanan</th>
                    <th className="align-right">Request</th>
                    <th className="align-right">p50</th>
                    <th className="align-right">p95</th>
                    <th className="align-right">p99</th>
                    <th className="align-right">Error 5xx</th>
                  </tr>
                </thead>
                <tbody>
                  {slowRoutes.map((route) => (
                    <tr
                      key={`${route.serviceId}:${route.method}:${route.routePattern}`}
                    >
                      <td data-primary="true" className="route-cell">
                        <span className="method-pill mono">{route.method}</span>{" "}
                        <Link
                          href={`/services/${route.serviceId}`}
                          className="mono cell-primary"
                        >
                          {route.routePattern}
                        </Link>
                      </td>
                      <td data-label="Layanan">
                        <Link href={`/services/${route.serviceId}`}>
                          {route.serviceName}
                        </Link>
                      </td>
                      <td data-label="Request" className="align-right num">
                        {route.totalRequests}
                      </td>
                      <td data-label="p50" className="align-right num">
                        {formatMs(route.p50Ms)}
                      </td>
                      <td
                        data-label="p95"
                        className="align-right num"
                        style={{ fontWeight: 700 }}
                      >
                        {formatMs(route.p95Ms)}
                      </td>
                      <td data-label="p99" className="align-right num">
                        {formatMs(route.p99Ms)}
                      </td>
                      <td
                        data-label="Error 5xx"
                        className="align-right num"
                        style={{
                          color:
                            route.errorRatePct > 0
                              ? "var(--status-down-ink)"
                              : "var(--ink-secondary)",
                          fontWeight: route.errorRatePct > 0 ? 700 : 400,
                        }}
                      >
                        {formatPct(route.errorRatePct)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}
