"use client";

import { useState } from "react";
import type { LatencySeriesPoint } from "@/lib/dashboard";
import type { MetricsWindow } from "@/lib/metrics";
import { formatAxisTime, formatMs, formatPct } from "@/lib/format";
import { SdkQuickstartEmptyState } from "./States";

const RANGE_LABELS: Record<MetricsWindow, string> = {
  "15m": "15 menit terakhir",
  "1h": "1 jam terakhir",
  "24h": "24 jam terakhir",
};

interface LatencyChartProps {
  series: LatencySeriesPoint[];
  range: MetricsWindow;
  latencyThresholdMs: number;
  loading: boolean;
  onRangeChange: (nextRange: MetricsWindow) => void;
}

const CHART_WIDTH = 760;
const CHART_HEIGHT = 270;
const PAD = { top: 20, right: 20, bottom: 34, left: 56 };
const PLOT_W = CHART_WIDTH - PAD.left - PAD.right;
const PLOT_H = CHART_HEIGHT - PAD.top - PAD.bottom;

export function LatencyChart({
  series,
  range,
  latencyThresholdMs,
  loading,
  onRangeChange,
}: LatencyChartProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const activeIndex =
    series.length === 0
      ? null
      : selectedIndex !== null && selectedIndex < series.length
        ? selectedIndex
        : series.length - 1;

  const activePoint = activeIndex !== null ? series[activeIndex] ?? null : null;

  const maxObserved = series.reduce(
    (max, pt) => Math.max(max, pt.p99Ms, pt.p95Ms, pt.p50Ms),
    0
  );
  const yMax = Math.max(latencyThresholdMs * 1.15, maxObserved * 1.15, 100);

  const getX = (index: number) => {
    if (series.length <= 1) return PAD.left + PLOT_W / 2;
    return PAD.left + (index / (series.length - 1)) * PLOT_W;
  };

  const getY = (valueMs: number) => {
    const ratio = Math.min(Math.max(valueMs / yMax, 0), 1);
    return PAD.top + PLOT_H - ratio * PLOT_H;
  };

  const buildPolyline = (pick: (pt: LatencySeriesPoint) => number) =>
    series.map((pt, idx) => `${getX(idx).toFixed(1)},${getY(pick(pt)).toFixed(1)}`).join(" ");

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => ({
    value: Math.round(yMax * fraction),
    y: getY(yMax * fraction),
  }));

  const xLabelIndices: number[] =
    series.length === 0
      ? []
      : series.length === 1
        ? [0]
        : Array.from(
            new Set([0, Math.floor((series.length - 1) / 2), series.length - 1])
          );

  const thresholdY = getY(latencyThresholdMs);

  return (
    <section className="card" aria-label="Grafik tren latensi">
      <div className="card-header">
        <div>
          <h2 className="card-title">
            Bagaimana tren latensi p50, p95, dan p99 selama {RANGE_LABELS[range]}?
          </h2>
          <p className="card-caption">
            Dihitung langsung di PostgreSQL memakai percentile_cont dengan ambang batas{" "}
            <span className="num">{latencyThresholdMs} ms</span>.
          </p>
        </div>

        <div className="segmented" role="group" aria-label="Rentang waktu metrik">
          {(["15m", "1h", "24h"] as MetricsWindow[]).map((option) => (
            <button
              key={option}
              type="button"
              className="segmented-btn"
              aria-pressed={range === option}
              disabled={loading}
              onClick={() => {
                setSelectedIndex(null);
                onRangeChange(option);
              }}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div className="card-body">
        {loading && (
          <p className="card-caption" role="status" aria-live="polite" style={{ marginBottom: 10 }}>
            Memuat ulang agregasi metrik untuk rentang {range}...
          </p>
        )}

        {series.length === 0 ? (
          <SdkQuickstartEmptyState
            title={`Belum ada data telemetri dalam ${RANGE_LABELS[range]}`}
            description="Pasang middleware @pulsescope/sdk-node pada aplikasi backend Anda untuk mulai mencatat latensi p50, p95, dan p99 per rute."
            showSettingsCta={false}
          />
        ) : (
          <>
            <div className="chart-legend" aria-label="Legenda seri grafik">
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: "var(--chart-p99)" }} />
                p99
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: "var(--chart-p95)" }} />
                p95
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: "var(--chart-p50)" }} />
                p50
              </span>
              <span className="legend-item">
                <span className="legend-swatch-dashed" />
                Ambang {latencyThresholdMs} ms
              </span>
            </div>

            {activePoint && (
              <div className="chart-inspector num" aria-live="polite">
                <span>
                  Waktu: <strong>{formatAxisTime(activePoint.bucketAt, range)}</strong>
                </span>
                <span style={{ color: "var(--chart-p50)", fontWeight: 600 }}>
                  p50: {formatMs(activePoint.p50Ms)}
                </span>
                <span style={{ color: "var(--chart-p95)", fontWeight: 600 }}>
                  p95: {formatMs(activePoint.p95Ms)}
                </span>
                <span style={{ color: "var(--chart-p99)", fontWeight: 600 }}>
                  p99: {formatMs(activePoint.p99Ms)}
                </span>
                <span>5xx: {formatPct(activePoint.errorRatePct)}</span>
                <span>Req: {activePoint.totalRequests}</span>
              </div>
            )}

            <div className="chart-svg-wrap">
              <svg
                viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                className="chart-svg"
                role="img"
                aria-label={`Grafik garis latensi p50, p95, dan p99 selama ${RANGE_LABELS[range]}`}
              >
                {yTicks.map((tick) => (
                  <g key={tick.value}>
                    <line
                      x1={PAD.left}
                      y1={tick.y}
                      x2={CHART_WIDTH - PAD.right}
                      y2={tick.y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />
                    <text
                      x={PAD.left - 8}
                      y={tick.y + 4}
                      textAnchor="end"
                      fontSize="11"
                      fill="#475569"
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {tick.value}ms
                    </text>
                  </g>
                ))}

                {/* Threshold reference line */}
                <line
                  x1={PAD.left}
                  y1={thresholdY}
                  x2={CHART_WIDTH - PAD.right}
                  y2={thresholdY}
                  stroke="#64748B"
                  strokeWidth="1.5"
                  strokeDasharray="5 4"
                />

                {series.length > 1 && (
                  <>
                    <polyline
                      fill="none"
                      stroke="#0F4C81"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={buildPolyline((pt) => pt.p50Ms)}
                    />
                    <polyline
                      fill="none"
                      stroke="#B45309"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={buildPolyline((pt) => pt.p95Ms)}
                    />
                    <polyline
                      fill="none"
                      stroke="#B91C1C"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={buildPolyline((pt) => pt.p99Ms)}
                    />
                  </>
                )}

                {series.map((pt, idx) => {
                  const cx = getX(idx);
                  const isFocused = idx === activeIndex;
                  return (
                    <g key={pt.bucketAt}>
                      {isFocused && (
                        <line
                          x1={cx}
                          y1={PAD.top}
                          x2={cx}
                          y2={PAD.top + PLOT_H}
                          stroke="#94A3B8"
                          strokeWidth="1"
                          strokeDasharray="3 3"
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={getY(pt.p99Ms)}
                        r={isFocused || series.length === 1 ? 4.5 : 2.8}
                        fill="#B91C1C"
                        stroke="#FFFFFF"
                        strokeWidth="1.2"
                      />
                      <circle
                        cx={cx}
                        cy={getY(pt.p95Ms)}
                        r={isFocused || series.length === 1 ? 4.5 : 2.8}
                        fill="#B45309"
                        stroke="#FFFFFF"
                        strokeWidth="1.2"
                      />
                      <circle
                        cx={cx}
                        cy={getY(pt.p50Ms)}
                        r={isFocused || series.length === 1 ? 4.5 : 2.8}
                        fill="#0F4C81"
                        stroke="#FFFFFF"
                        strokeWidth="1.2"
                      />
                      {/* Transparent accessible hit target */}
                      <rect
                        x={cx - 12}
                        y={PAD.top}
                        width={24}
                        height={PLOT_H}
                        fill="transparent"
                        tabIndex={0}
                        role="button"
                        aria-label={`Inspeksi titik ${formatAxisTime(pt.bucketAt, range)}: p50 ${pt.p50Ms} ms, p95 ${pt.p95Ms} ms, p99 ${pt.p99Ms} ms`}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onFocus={() => setSelectedIndex(idx)}
                        onClick={() => setSelectedIndex(idx)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedIndex(idx);
                          }
                        }}
                      />
                    </g>
                  );
                })}

                {xLabelIndices.map((idx) => {
                  const pt = series[idx];
                  if (!pt) return null;
                  const x = getX(idx);
                  const anchor =
                    xLabelIndices.length === 1
                      ? "middle"
                      : idx === 0
                        ? "start"
                        : idx === series.length - 1
                          ? "end"
                          : "middle";
                  return (
                    <text
                      key={pt.bucketAt}
                      x={x}
                      y={CHART_HEIGHT - 10}
                      textAnchor={anchor}
                      fontSize="11"
                      fill="#475569"
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {formatAxisTime(pt.bucketAt, range)}
                    </text>
                  );
                })}
              </svg>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
