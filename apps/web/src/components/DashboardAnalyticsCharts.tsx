"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type {
  GlobalSlowRouteItem,
  GlobalStatusDistribution,
  LatencySeriesPoint,
} from "@/lib/dashboard";
import { formatAxisTime, formatMs } from "@/lib/format";
import { SdkQuickstartEmptyState } from "./States";

interface DashboardAnalyticsChartsProps {
  series: LatencySeriesPoint[];
  slowRoutes: GlobalSlowRouteItem[];
  statusDist: GlobalStatusDistribution;
}

function buildSmoothPoints(
  series: LatencySeriesPoint[],
  pick: (p: LatencySeriesPoint) => number,
  yMax: number,
  plotH: number,
  padLeft: number,
  padTop: number,
  plotW: number
): Array<{ x: number; y: number }> {
  return series.map((pt, i) => {
    const x =
      series.length <= 1
        ? padLeft + plotW / 2
        : padLeft + (i / (series.length - 1)) * plotW;
    const ratio = Math.min(Math.max(pick(pt) / yMax, 0), 1);
    const y = padTop + plotH - ratio * plotH;
    return { x, y };
  });
}

function pointsToLinePath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  return pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
}

function pointsToAreaPath(
  pts: Array<{ x: number; y: number }>,
  bottomY: number
): string {
  if (pts.length < 2) return "";
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  return `${pointsToLinePath(pts)} L${last.x.toFixed(1)},${bottomY.toFixed(1)} L${first.x.toFixed(1)},${bottomY.toFixed(1)} Z`;
}

export function DashboardAnalyticsCharts({
  series,
  slowRoutes,
  statusDist,
}: DashboardAnalyticsChartsProps) {
  const [latIdx, setLatIdx] = useState<number | null>(null);
  const [tpIdx, setTpIdx] = useState<number | null>(null);
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const update = () => setIsCompact(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const W = isCompact ? 460 : 920;
  const H_LAT = isCompact ? 215 : 235;
  const H_TP = isCompact ? 175 : 185;
  const PAD = isCompact
    ? { top: 18, right: 14, bottom: 32, left: 58 }
    : { top: 18, right: 18, bottom: 32, left: 60 };
  const PW = W - PAD.left - PAD.right;
  const axisFontSize = isCompact ? 13 : 11.5;

  if (series.length === 0 && slowRoutes.length === 0) {
    return (
      <section className="card">
        <SdkQuickstartEmptyState
          title="Belum ada metrik request masuk dalam 1 jam terakhir"
          description="Layanan sudah terdaftar, tetapi belum ada batch telemetri yang dikirim ke POST /api/ingest. Pasang 5 baris SDK berikut agar seluruh 4 grafik observability langsung aktif."
          showSettingsCta={false}
        />
      </section>
    );
  }

  // ---- Chart 1: Latency Trend (p50, p95, p99 + soft area fills + latest value pills) ----
  const latPlotH = H_LAT - PAD.top - PAD.bottom;
  const activeLatIdx =
    series.length === 0
      ? null
      : latIdx !== null && latIdx < series.length
        ? latIdx
        : series.length - 1;
  const activeLat = activeLatIdx !== null ? series[activeLatIdx] ?? null : null;

  const maxLatObserved = series.reduce(
    (m, p) => Math.max(m, p.p99Ms, p.p95Ms, p.p50Ms),
    0
  );
  const latYMax = Math.max(Math.ceil((maxLatObserved * 1.2) / 20) * 20, 100);
  const latYTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    val: Math.round(latYMax * f),
    y: PAD.top + latPlotH - f * latPlotH,
  }));

  const p50Pts = buildSmoothPoints(series, (p) => p.p50Ms, latYMax, latPlotH, PAD.left, PAD.top, PW);
  const p95Pts = buildSmoothPoints(series, (p) => p.p95Ms, latYMax, latPlotH, PAD.left, PAD.top, PW);
  const p99Pts = buildSmoothPoints(series, (p) => p.p99Ms, latYMax, latPlotH, PAD.left, PAD.top, PW);
  const latBottomY = PAD.top + latPlotH;

  // ---- Chart 2: Throughput & Ingestion Rate ----
  const tpPlotH = H_TP - PAD.top - PAD.bottom;
  const activeTpIdx =
    series.length === 0
      ? null
      : tpIdx !== null && tpIdx < series.length
        ? tpIdx
        : series.length - 1;
  const activeTp = activeTpIdx !== null ? series[activeTpIdx] ?? null : null;

  // Rate in events/min (each 1h bucket is 5 minutes = 300s; compute req/s for precision)
  const getRate = (pt: LatencySeriesPoint) =>
    Math.round((pt.totalRequests / 300) * 100) / 100;
  const maxReqObserved = series.reduce((m, p) => Math.max(m, p.totalRequests), 0);
  const tpYMax = Math.max(Math.ceil((maxReqObserved * 1.2) / 10) * 10, 20);
  const tpYTicks = [0, 0.33, 0.66, 1].map((f) => ({
    val: Math.round(tpYMax * f),
    y: PAD.top + tpPlotH - f * tpPlotH,
  }));
  const tpPts = buildSmoothPoints(series, (p) => p.totalRequests, tpYMax, tpPlotH, PAD.left, PAD.top, PW);
  const tpBottomY = PAD.top + tpPlotH;

  const xLabelIndices =
    series.length <= 1
      ? series.length === 1
        ? [0]
        : []
      : Array.from(
          new Set([
            0,
            Math.floor((series.length - 1) * 0.33),
            Math.floor((series.length - 1) * 0.66),
            series.length - 1,
          ])
        );

  // ---- Chart 3: Slowest Routes Horizontal Comparative Bar (p95 charcoal + p99 orange tail) ----
  const maxRouteP99 = slowRoutes.reduce((m, r) => Math.max(m, r.p99Ms), 100);

  // ---- Chart 4: HTTP Status Codes Donut Chart ----
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const donutSegments = [
    {
      label: "200 OK",
      pct: statusDist.ok200Pct,
      count: statusDist.ok200Count,
      color: "#2B2B29",
    },
    {
      label: "2xx / 3xx",
      pct: statusDist.other2xx3xxPct,
      count: statusDist.other2xx3xxCount,
      color: "#F97316",
    },
    {
      label: "5xx Errors",
      pct: statusDist.err5xxPct,
      count: statusDist.err5xxCount,
      color: "#DC2626",
    },
  ];
  let cumulativePct = 0;

  return (
    <div className="section-stack">
      {/* Grafik 1: Tren Latensi API (1 Jam Terakhir) */}
      <section className="card" aria-label="Grafik tren latensi API 1 jam terakhir">
        <div className="card-header">
          <div>
            <h2 className="card-title">Tren Latensi API (1 Jam Terakhir)</h2>
            <p className="card-caption">
              Agregasi PostgreSQL percentile_cont untuk p50, p95, dan p99 per bucket 5 menit.
            </p>
          </div>
          <div className="chart-legend" style={{ marginBottom: 0 }}>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: "#2B2B29" }} />
              p50
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: "#F97316" }} />
              p95
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: "#DC2626" }} />
              p99
            </span>
          </div>
        </div>

        <div className="card-body">
          {activeLat && (
            <div className="chart-inspector num" aria-live="polite">
              <span>
                Bucket: <strong>{formatAxisTime(activeLat.bucketAt, "1h")}</strong>
              </span>
              <span className="metric-pill-inline is-p99">
                P99: {formatMs(activeLat.p99Ms)}
              </span>
              <span className="metric-pill-inline is-p95">
                P95: {formatMs(activeLat.p95Ms)}
              </span>
              <span className="metric-pill-inline is-p50">
                P50: {formatMs(activeLat.p50Ms)}
              </span>
              <span>Volume: {activeLat.totalRequests} req</span>
            </div>
          )}

          <div className="chart-svg-wrap">
            <svg
              viewBox={`0 0 ${W} ${H_LAT}`}
              className="chart-svg"
              role="img"
              aria-label="Grafik garis dan area tren latensi p50, p95, dan p99 selama 1 jam terakhir"
            >
              <defs>
                <linearGradient id="gradP99" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#DC2626" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#DC2626" stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id="gradP95" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F97316" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#F97316" stopOpacity="0.02" />
                </linearGradient>
                <linearGradient id="gradP50" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2B2B29" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#2B2B29" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {latYTicks.map((t) => (
                <g key={t.val}>
                  <line
                    x1={PAD.left}
                    y1={t.y}
                    x2={W - PAD.right}
                    y2={t.y}
                    stroke="#EFECE6"
                    strokeWidth="1.2"
                  />
                  <text
                    x={PAD.left - 8}
                    y={t.y + 4.5}
                    textAnchor="end"
                    fontSize={axisFontSize}
                    fontWeight="600"
                    fill="#44403C"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {t.val} ms
                  </text>
                </g>
              ))}

              {series.length > 1 && (
                <>
                  <path d={pointsToAreaPath(p99Pts, latBottomY)} fill="url(#gradP99)" />
                  <path d={pointsToAreaPath(p95Pts, latBottomY)} fill="url(#gradP95)" />
                  <path d={pointsToAreaPath(p50Pts, latBottomY)} fill="url(#gradP50)" />

                  <path
                    d={pointsToLinePath(p99Pts)}
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                  />
                  <path
                    d={pointsToLinePath(p95Pts)}
                    fill="none"
                    stroke="#F97316"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  <path
                    d={pointsToLinePath(p50Pts)}
                    fill="none"
                    stroke="#2B2B29"
                    strokeWidth="2.3"
                    strokeLinejoin="round"
                  />
                </>
              )}

              {series.map((pt, idx) => {
                const x = p95Pts[idx]!.x;
                const focused = idx === activeLatIdx;
                return (
                  <g key={pt.bucketAt}>
                    {focused && (
                      <line
                        x1={x}
                        y1={PAD.top}
                        x2={x}
                        y2={latBottomY}
                        stroke="#A8A29E"
                        strokeWidth="1.1"
                        strokeDasharray="3 3"
                      />
                    )}
                    <circle
                      cx={x}
                      cy={p99Pts[idx]!.y}
                      r={focused ? 4.5 : 2.6}
                      fill="#DC2626"
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />
                    <circle
                      cx={x}
                      cy={p95Pts[idx]!.y}
                      r={focused ? 4.6 : 2.7}
                      fill="#F97316"
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />
                    <circle
                      cx={x}
                      cy={p50Pts[idx]!.y}
                      r={focused ? 4.5 : 2.6}
                      fill="#2B2B29"
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />
                    <rect
                      x={x - 16}
                      y={PAD.top}
                      width={32}
                      height={latPlotH}
                      fill="transparent"
                      tabIndex={0}
                      role="button"
                      aria-label={`Latensi ${formatAxisTime(pt.bucketAt, "1h")}: p50 ${pt.p50Ms} ms, p95 ${pt.p95Ms} ms, p99 ${pt.p99Ms} ms`}
                      onMouseEnter={() => setLatIdx(idx)}
                      onFocus={() => setLatIdx(idx)}
                      onClick={() => setLatIdx(idx)}
                    />
                  </g>
                );
              })}

              {xLabelIndices.map((idx) => (
                <text
                  key={series[idx]!.bucketAt}
                  x={p95Pts[idx]!.x}
                  y={H_LAT - 8}
                  textAnchor={
                    idx === 0 ? "start" : idx === series.length - 1 ? "end" : "middle"
                  }
                  fontSize={axisFontSize}
                  fontWeight="600"
                  fill="#44403C"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {formatAxisTime(series[idx]!.bucketAt, "1h")}
                </text>
              ))}
            </svg>
          </div>
        </div>
      </section>

      {/* Grafik 2: Throughput & Ingestion Rate */}
      <section className="card" aria-label="Grafik throughput dan ingestion rate">
        <div className="card-header">
          <div>
            <h2 className="card-title">Throughput &amp; Ingestion Rate</h2>
            <p className="card-caption">
              Volume request masuk per bucket 5 menit selama 1 jam terakhir.
            </p>
          </div>
          {activeTp && (
            <span className="summary-chip num">
              {formatAxisTime(activeTp.bucketAt, "1h")} · {activeTp.totalRequests} req ({getRate(activeTp)} ev/s)
            </span>
          )}
        </div>

        <div className="card-body">
          <div className="chart-svg-wrap">
            <svg
              viewBox={`0 0 ${W} ${H_TP}`}
              className="chart-svg"
              role="img"
              aria-label="Grafik area volume throughput request selama 1 jam terakhir"
            >
              <defs>
                <linearGradient id="gradThroughput" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2B2B29" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#2B2B29" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {tpYTicks.map((t) => (
                <g key={t.val}>
                  <line
                    x1={PAD.left}
                    y1={t.y}
                    x2={W - PAD.right}
                    y2={t.y}
                    stroke="#EFECE6"
                    strokeWidth="1.2"
                  />
                  <text
                    x={PAD.left - 8}
                    y={t.y + 4.5}
                    textAnchor="end"
                    fontSize={axisFontSize}
                    fontWeight="600"
                    fill="#44403C"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {t.val} req
                  </text>
                </g>
              ))}

              {series.length > 1 && (
                <>
                  <path d={pointsToAreaPath(tpPts, tpBottomY)} fill="url(#gradThroughput)" />
                  <path
                    d={pointsToLinePath(tpPts)}
                    fill="none"
                    stroke="#2B2B29"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                  />
                </>
              )}

              {series.map((pt, idx) => {
                const { x, y } = tpPts[idx]!;
                const focused = idx === activeTpIdx;
                return (
                  <g key={pt.bucketAt}>
                    <circle
                      cx={x}
                      cy={y}
                      r={focused ? 4.5 : 2.6}
                      fill={focused ? "#F97316" : "#2B2B29"}
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />
                    <rect
                      x={x - 16}
                      y={PAD.top}
                      width={32}
                      height={tpPlotH}
                      fill="transparent"
                      tabIndex={0}
                      role="button"
                      aria-label={`Throughput ${formatAxisTime(pt.bucketAt, "1h")}: ${pt.totalRequests} request`}
                      onMouseEnter={() => setTpIdx(idx)}
                      onFocus={() => setTpIdx(idx)}
                      onClick={() => setTpIdx(idx)}
                    />
                  </g>
                );
              })}

              {xLabelIndices.map((idx) => (
                <text
                  key={series[idx]!.bucketAt}
                  x={tpPts[idx]!.x}
                  y={H_TP - 8}
                  textAnchor={
                    idx === 0 ? "start" : idx === series.length - 1 ? "end" : "middle"
                  }
                  fontSize={axisFontSize}
                  fontWeight="600"
                  fill="#44403C"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {formatAxisTime(series[idx]!.bucketAt, "1h")}
                </text>
              ))}
            </svg>
          </div>
        </div>
      </section>

      {/* Bottom Split: Grafik 3 (Rute Terlambat Bar Chart) + Grafik 4 (HTTP Status Donut) */}
      <div className="analytics-bottom-grid">
        <section className="card" aria-label="Rute terlambat berdasarkan p99 tertinggi">
          <div className="card-header">
            <div>
              <h2 className="card-title">Rute Terlambat (Sorted by p99 DESC)</h2>
              <p className="card-caption">
                Batang charcoal menunjukkan p95 dan segmen oranye menunjukkan ekor p99.
              </p>
            </div>
            <span className="card-caption num">{slowRoutes.length} rute</span>
          </div>

          <div className="card-body">
            <div className="route-bar-list">
              {slowRoutes.map((route) => {
                const p95Pct = Math.max(4, Math.min(100, (route.p95Ms / maxRouteP99) * 100));
                const p99ExtraPct = Math.max(
                  0,
                  Math.min(100 - p95Pct, ((route.p99Ms - route.p95Ms) / maxRouteP99) * 100)
                );
                return (
                  <div
                    key={`${route.serviceId}:${route.method}:${route.routePattern}`}
                    className="route-bar-item"
                  >
                    <div className="route-bar-meta">
                      <div className="route-bar-name">
                        <span className="method-pill mono">{route.method}</span>{" "}
                        <Link
                          href={`/services/${route.serviceId}`}
                          className="mono cell-primary"
                        >
                          {route.routePattern}
                        </Link>
                      </div>
                      <span className="route-bar-req num">
                        {route.totalRequests.toLocaleString("id-ID")} req
                      </span>
                    </div>

                    <div
                      className="route-bar-track"
                      role="img"
                      aria-label={`${route.routePattern}: p95 ${route.p95Ms} ms, p99 ${route.p99Ms} ms`}
                    >
                      <div
                        className="route-bar-p95"
                        style={{ width: `${p95Pct}%` }}
                      />
                      {p99ExtraPct > 0 && (
                        <div
                          className="route-bar-p99"
                          style={{ width: `${Math.max(p99ExtraPct, 2.5)}%` }}
                        />
                      )}
                    </div>

                    <div className="route-bar-labels num">
                      <span>p95: {formatMs(route.p95Ms)}</span>
                      <span style={{ color: "var(--accent-text)", fontWeight: 700 }}>
                        p99: {formatMs(route.p99Ms)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="card" aria-label="Distribusi HTTP status codes dan errors">
          <div className="card-header">
            <div>
              <h2 className="card-title">HTTP Status Codes &amp; Errors</h2>
              <p className="card-caption">Proporsi respon selama 1 jam terakhir.</p>
            </div>
          </div>

          <div className="card-body">
            <div className="donut-layout">
              <svg
                viewBox="0 0 140 140"
                className="donut-svg"
                role="img"
                aria-label={`Distribusi HTTP: 200 OK ${statusDist.ok200Pct}%, 2xx/3xx ${statusDist.other2xx3xxPct}%, 5xx ${statusDist.err5xxPct}%`}
              >
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="#EFECE6"
                  strokeWidth="18"
                />
                {donutSegments.map((seg) => {
                  if (seg.pct <= 0) return null;
                  const dashLen = (seg.pct / 100) * circumference;
                  const offset = -((cumulativePct / 100) * circumference);
                  cumulativePct += seg.pct;
                  return (
                    <circle
                      key={seg.label}
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="18"
                      strokeDasharray={`${dashLen.toFixed(2)} ${circumference.toFixed(2)}`}
                      strokeDashoffset={offset.toFixed(2)}
                      transform="rotate(-90 70 70)"
                    />
                  );
                })}
                <text
                  x="70"
                  y="66"
                  textAnchor="middle"
                  fontSize="16"
                  fontWeight="800"
                  fill="#141413"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {statusDist.ok200Pct.toFixed(1)}%
                </text>
                <text
                  x="70"
                  y="83"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="600"
                  fill="#57534E"
                >
                  200 OK
                </text>
              </svg>

              <ul className="donut-legend num">
                {donutSegments.map((seg) => (
                  <li key={seg.label} className="donut-legend-row">
                    <span className="donut-legend-left">
                      <span
                        className="donut-dot"
                        style={{ backgroundColor: seg.color }}
                        aria-hidden="true"
                      />
                      <span>{seg.label}</span>
                    </span>
                    <span className="donut-legend-pct">
                      {seg.pct.toFixed(2)}%
                    </span>
                  </li>
                ))}
                <li className="donut-legend-total">
                  <span>Total sampel</span>
                  <strong>{statusDist.totalRequests.toLocaleString("id-ID")} req</strong>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
