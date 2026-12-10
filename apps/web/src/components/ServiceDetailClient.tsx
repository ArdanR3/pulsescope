"use client";

import { useState } from "react";
import type { ServiceDetailPayload } from "@/lib/dashboard";
import type { MetricsWindow } from "@/lib/metrics";
import { formatMs, formatPct, formatTimestampShort } from "@/lib/format";
import { LatencyChart } from "./LatencyChart";
import { IncidentStatusBadge, ServiceStatusBadge } from "./StatusBadge";

export function ServiceDetailClient({
  initialDetail,
}: {
  initialDetail: ServiceDetailPayload;
}) {
  const [detail, setDetail] = useState<ServiceDetailPayload>(initialDetail);
  const [loadingRange, setLoadingRange] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const handleRangeChange = async (nextRange: MetricsWindow) => {
    if (nextRange === detail.range) return;
    setLoadingRange(true);
    setFetchError(null);
    try {
      const response = await fetch(
        `/api/services/${encodeURIComponent(detail.service.id)}/metrics?range=${nextRange}`,
        { cache: "no-store" }
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `HTTP ${response.status}`);
      }
      const nextDetail = (await response.json()) as ServiceDetailPayload;
      setDetail(nextDetail);
    } catch (error) {
      setFetchError(
        error instanceof Error
          ? error.message
          : "Gagal memperbarui data metrik untuk rentang waktu yang dipilih."
      );
    } finally {
      setLoadingRange(false);
    }
  };

  return (
    <div className="section-stack">
      {fetchError && (
        <div className="notice-box is-error" role="alert">
          Gagal memuat rentang waktu baru: {fetchError}
        </div>
      )}

      <LatencyChart
        series={detail.series}
        range={detail.range}
        latencyThresholdMs={detail.service.latencyThresholdMs}
        loading={loadingRange}
        onRangeChange={handleRangeChange}
      />

      <section className="card" aria-label="Endpoint paling lambat">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Endpoint paling lambat pada rentang {detail.range}
            </h2>
            <p className="card-caption">
              Diurutkan berdasarkan p95 tertinggi dengan pola URL yang sudah dinormalisasi.
            </p>
          </div>
          <span className="card-caption num">{detail.routes.length} rute terdeteksi</span>
        </div>

        {detail.routes.length === 0 ? (
          <div className="card-body">
            <p className="card-caption" style={{ margin: 0 }}>
              Belum ada request tercatat pada rentang {detail.range}. Kirim traffic melalui SDK
              untuk melihat p50, p95, dan p99 per endpoint.
            </p>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Endpoint</th>
                <th className="align-right">Request</th>
                <th className="align-right">p50</th>
                <th className="align-right">p95</th>
                <th className="align-right">p99</th>
                <th className="align-right">Error 5xx</th>
              </tr>
            </thead>
            <tbody>
              {detail.routes.map((route) => {
                const isSlowRoute = route.p95Ms > detail.service.latencyThresholdMs;
                return (
                  <tr key={`${route.method}:${route.routePattern}`}>
                    <td data-primary="true" className="route-cell">
                      <span className="method-pill mono">{route.method}</span>{" "}
                      <span className="mono cell-primary">{route.routePattern}</span>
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
                      style={{
                        fontWeight: 700,
                        color: isSlowRoute ? "var(--status-slow-ink)" : "var(--ink-primary)",
                      }}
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
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <div className="two-col-detail">
        <section className="card" aria-label="Riwayat health check terbaru">
          <div className="card-header">
            <div>
              <h2 className="card-title">Riwayat Health Check Terbaru</h2>
              <p className="card-caption">
                Endpoint target: <span className="mono">{detail.service.healthPath}</span>
              </p>
            </div>
          </div>

          {detail.recentChecks.length === 0 ? (
            <div className="card-body">
              <p className="card-caption" style={{ margin: 0 }}>
                Worker belum mencatat pemeriksaan untuk layanan ini. Jalankan apps/worker untuk
                memulai pengecekan berkala.
              </p>
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th className="align-right">HTTP</th>
                  <th className="align-right">Respon</th>
                  <th className="align-right">Waktu</th>
                </tr>
              </thead>
              <tbody>
                {detail.recentChecks.slice(0, 10).map((chk) => (
                  <tr key={chk.id}>
                    <td data-primary="true">
                      <ServiceStatusBadge status={chk.isUp ? "UP" : "DOWN"} />
                      {chk.errorMessage && (
                        <span className="cell-secondary">{chk.errorMessage}</span>
                      )}
                    </td>
                    <td data-label="HTTP" className="align-right num mono">
                      {chk.httpStatus ?? "-"}
                    </td>
                    <td data-label="Respon" className="align-right num">
                      {formatMs(chk.responseMs)}
                    </td>
                    <td data-label="Waktu" className="align-right num">
                      {formatTimestampShort(chk.checkedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card" aria-label="Insiden layanan">
          <div className="card-header">
            <div>
              <h2 className="card-title">Riwayat Insiden Layanan</h2>
              <p className="card-caption">Catatan gangguan SERVICE_DOWN dan SLOW_LATENCY.</p>
            </div>
          </div>

          {detail.incidents.length === 0 ? (
            <div className="card-body">
              <p className="card-caption" style={{ margin: 0 }}>
                Tidak ada insiden tercatat untuk layanan ini.
              </p>
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Status & Aturan</th>
                  <th className="align-right">Durasi</th>
                  <th className="align-right">Mulai</th>
                </tr>
              </thead>
              <tbody>
                {detail.incidents.slice(0, 10).map((inc) => (
                  <tr key={inc.id}>
                    <td data-primary="true">
                      <IncidentStatusBadge status={inc.status} />{" "}
                      <span className="method-pill mono">{inc.ruleType}</span>
                      <span className="cell-secondary">{inc.summary}</span>
                    </td>
                    <td data-label="Durasi" className="align-right num">
                      {inc.downtimeFormatted}
                    </td>
                    <td data-label="Mulai" className="align-right num">
                      {formatTimestampShort(inc.openedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
