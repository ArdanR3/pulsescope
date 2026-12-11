"use client";

import * as React from "react";

export type PulseStageId = "01" | "02" | "03" | "04" | "05";

export interface PulseDeckTelemetry {
  serviceCount: number;
  p95Ms: number | null;
  p99Ms: number | null;
  uptimePct: number | null;
}

export interface StageAccentTheme {
  accent: string;
  solidBg: string;
  softBg: string;
  border: string;
  ink: string;
}

export const STAGE_THEMES: Record<PulseStageId, StageAccentTheme> = {
  "01": {
    accent: "#2563EB",
    solidBg: "#2563EB",
    softBg: "#EFF6FF",
    border: "#93C5FD",
    ink: "#1D4ED8",
  },
  "02": {
    accent: "#7C3AED",
    solidBg: "#7C3AED",
    softBg: "#F5F3FF",
    border: "#C4B5FD",
    ink: "#6D28D9",
  },
  "03": {
    accent: "#EA580C",
    solidBg: "#C2410C",
    softBg: "#FFF7ED",
    border: "#FDBA74",
    ink: "#9A3412",
  },
  "04": {
    accent: "#E11D48",
    solidBg: "#BE123C",
    softBg: "#FFF1F2",
    border: "#FDA4AF",
    ink: "#9F1239",
  },
  "05": {
    accent: "#059669",
    solidBg: "#047857",
    softBg: "#ECFDF5",
    border: "#6EE7B7",
    ink: "#065F46",
  },
};

interface PulseScopeDeckFigureProps {
  telemetry: PulseDeckTelemetry;
  selectedStage: PulseStageId;
  onSelectStage: (stage: PulseStageId) => void;
}

/* Precision 30-degree architectural isometric projection in 760x445 canvas */
const COS30 = 0.8660254;
const SIN30 = 0.5;
const ORIGIN_X = 376;
const ORIGIN_Y = 238;

function iso(x: number, y: number, z: number): [number, number] {
  const sx = ORIGIN_X + (x - y) * COS30;
  const sy = ORIGIN_Y + (x + y) * SIN30 - z;
  return [Math.round(sx * 10) / 10, Math.round(sy * 10) / 10];
}

function pts(list: Array<[number, number, number]>): string {
  return list.map(([x, y, z]) => iso(x, y, z).join(",")).join(" ");
}

function pathIso(list: Array<[number, number, number]>): string {
  return list
    .map(([x, y, z], i) => {
      const [sx, sy] = iso(x, y, z);
      return `${i === 0 ? "M" : "L"}${sx},${sy}`;
    })
    .join(" ");
}

function IsoBox({
  x,
  y,
  z,
  w,
  d,
  h,
  topFill,
  leftFill,
  rightFill,
  stroke = "#2B2B29",
  strokeWidth = 1.25,
  topOpacity = 1,
}: {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  topFill: string;
  leftFill: string;
  rightFill: string;
  stroke?: string;
  strokeWidth?: number;
  topOpacity?: number;
}) {
  const top = pts([
    [x, y, z + h],
    [x + w, y, z + h],
    [x + w, y + d, z + h],
    [x, y + d, z + h],
  ]);
  const left = pts([
    [x, y + d, z],
    [x + w, y + d, z],
    [x + w, y + d, z + h],
    [x, y + d, z + h],
  ]);
  const right = pts([
    [x + w, y, z],
    [x + w, y + d, z],
    [x + w, y + d, z + h],
    [x + w, y, z + h],
  ]);

  return (
    <g stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round">
      <polygon points={left} fill={leftFill} />
      <polygon points={right} fill={rightFill} />
      <polygon points={top} fill={topFill} fillOpacity={topOpacity} />
    </g>
  );
}

/* Crisp isometric cylinder disk with accent ring */
function IsoCylinder({
  cx,
  cy,
  z,
  rx,
  h,
  topFill = "#FFFFFF",
  bodyFill = "#EDE7DD",
  ringColor = "#EA580C",
  stroke = "#2B2B29",
}: {
  cx: number;
  cy: number;
  z: number;
  rx: number;
  h: number;
  topFill?: string;
  bodyFill?: string;
  ringColor?: string;
  stroke?: string;
}) {
  const ry = Math.round(rx * 0.56 * 10) / 10;
  const [bx, by] = iso(cx, cy, z);
  const [tx, ty] = iso(cx, cy, z + h);
  const ringY = by - h * 0.52;

  return (
    <g stroke={stroke} strokeWidth={1.25} strokeLinejoin="round">
      <path
        d={`M ${tx - rx} ${ty} L ${bx - rx} ${by} A ${rx} ${ry} 0 0 0 ${bx + rx} ${by} L ${tx + rx} ${ty} Z`}
        fill={bodyFill}
      />
      <path
        d={`M ${bx - rx} ${ringY} A ${rx} ${ry} 0 0 0 ${bx + rx} ${ringY}`}
        fill="none"
        stroke={ringColor}
        strokeWidth={2.2}
      />
      <ellipse cx={tx} cy={ty} rx={rx} ry={ry} fill={topFill} />
      <ellipse
        cx={tx}
        cy={ty}
        rx={rx * 0.54}
        ry={ry * 0.54}
        fill="none"
        stroke={ringColor}
        strokeWidth={1}
        strokeOpacity={0.55}
      />
    </g>
  );
}

const STAGE_ORDER: PulseStageId[] = ["01", "02", "03", "04", "05"];

/* Radial + vertical 3-layer Explode View displacement per station */
const EXPLODE_OFFSETS: Record<PulseStageId, [number, number]> = {
  "01": [-16, -34],
  "02": [-6, -24],
  "03": [0, -34],
  "04": [10, -28],
  "05": [10, -32],
};

export function PulseScopeDeckFigure({
  telemetry,
  selectedStage,
  onSelectStage,
}: PulseScopeDeckFigureProps) {
  const [exploded, setExploded] = React.useState(false);
  const [reducedMotion, setReducedMotion] = React.useState(false);

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const p95Num = telemetry.p95Ms !== null ? telemetry.p95Ms : 58.3;
  const p99Num = telemetry.p99Ms !== null ? telemetry.p99Ms : 83.8;
  const uptimeNum = telemetry.uptimePct !== null ? telemetry.uptimePct : 100.0;

  const p95Label = `${p95Num.toFixed(1)} ms`;
  const p99Label = `${p99Num.toFixed(1)} ms`;
  const uptimeStatus = `UP ${Math.round(uptimeNum)}%`;
  const p99Status = `P99 ${p99Num.toFixed(1)}MS`;

  const pipeLiftY = exploded ? -10 : 0;

  const isStageOpen = (id: PulseStageId) => exploded || selectedStage === id;
  const stationShift = (id: PulseStageId): [number, number] =>
    exploded ? EXPLODE_OFFSETS[id] : [0, 0];

  const stageOpacity = (id: PulseStageId) =>
    exploded || selectedStage === id ? 1 : 0.72;

  const pipeActive = (pair: [PulseStageId, PulseStageId]) =>
    exploded || selectedStage === pair[0] || selectedStage === pair[1];

  const activeTheme = STAGE_THEMES[selectedStage];

  const stageMeta: Record<
    PulseStageId,
    { label: string; metric: string; status: string; shortTab: string }
  > = {
    "01": {
      label: "01 · SDK Collector",
      metric: "5 baris · 1500 ms timeout · 25 ev/batch",
      status: "STREAMING",
      shortTab: "01 SDK",
    },
    "02": {
      label: "02 · Bulk Ingest",
      metric: "18.273 ev/s · Zod + SHA-256 + UNNEST",
      status: "18.2K EV/S",
      shortTab: "02 Ingest",
    },
    "03": {
      label: "03 · PostgreSQL",
      metric: `p95 ${p95Label} · p99 ${p99Label}`,
      status: p99Status,
      shortTab: "03 PGSQL",
    },
    "04": {
      label: "04 · SSRF Worker",
      metric: "DNS + manual redirect lock · 5s timeout",
      status: "SSRF LOCKED",
      shortTab: "04 Worker",
    },
    "05": {
      label: "05 · Alert Dispatcher",
      metric: "Discord & Telegram · 15m cooldown · 40/40",
      status: uptimeStatus,
      shortTab: "05 Alert",
    },
  };

  const currentMeta = stageMeta[selectedStage];

  React.useEffect(() => {
    function onWindowKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (document.querySelector('[role="dialog"]')) return;

      const idx = STAGE_ORDER.indexOf(selectedStage);
      if (e.key === "ArrowRight") {
        e.preventDefault();
        onSelectStage(STAGE_ORDER[(idx + 1) % STAGE_ORDER.length]!);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onSelectStage(
          STAGE_ORDER[(idx - 1 + STAGE_ORDER.length) % STAGE_ORDER.length]!
        );
      } else if (
        e.key.toLowerCase() === "e" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setExploded((prev) => !prev);
      }
    }

    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, [selectedStage, onSelectStage]);

  /* Dynamic callout anchor endpoints that track both radial Explode View and internal openings */
  const s01 = stationShift("01");
  const a01Base = iso(-156, 20, 42);
  const a01: [number, number] = [a01Base[0] + s01[0], a01Base[1] + s01[1]];

  const s02 = stationShift("02");
  const a02Base = iso(-60, 122, 18);
  const a02: [number, number] = [a02Base[0] + s02[0], a02Base[1] + s02[1]];

  const s03 = stationShift("03");
  const a03Base = iso(-2, -16, 58);
  const a03: [number, number] = [a03Base[0] + s03[0], a03Base[1] + s03[1]];

  const s04 = stationShift("04");
  const open04 = isStageOpen("04");
  const a04Base = iso(136, 4, 14);
  const a04: [number, number] = [
    a04Base[0] + s04[0] + (open04 ? 10 : 0),
    a04Base[1] + s04[1] + (open04 ? 6 : 0),
  ];

  const s05 = stationShift("05");
  const a05Base = iso(195, -117, 78);
  const a05: [number, number] = [a05Base[0] + s05[0], a05Base[1] + s05[1]];

  /* Blueprint drop-line anchors connecting baseplate sockets to lifted+radial units */
  const dropLinks: Array<{
    id: PulseStageId;
    base: [number, number, number];
  }> = [
    { id: "01", base: [-154, 26, 0] },
    { id: "02", base: [-60, 120, 0] },
    { id: "03", base: [10, 4, 0] },
    { id: "04", base: [60, -110, 0] },
    { id: "04", base: [136, 4, 0] },
    { id: "05", base: [195, -117, 0] },
  ];

  /* Pipe routes on Layer 2 with unique IDs for live <animateMotion> packets */
  const conduits: Array<{
    id: string;
    pair: [PulseStageId, PulseStageId];
    accentStage: PulseStageId;
    points: Array<[number, number, number]>;
    dur: string;
    begin: string;
  }> = [
    {
      id: "ps_conduit_01_02",
      pair: ["01", "02"],
      accentStage: "01",
      points: [
        [-130, 48, 2.5],
        [-98, 72, 2.5],
        [-84, 106, 2.5],
      ],
      dur: "2.1s",
      begin: "0s",
    },
    {
      id: "ps_conduit_02_03",
      pair: ["02", "03"],
      accentStage: "02",
      points: [
        [-38, 104, 2.5],
        [-22, 74, 2.5],
        [-22, 34, 2.5],
      ],
      dur: "2.0s",
      begin: "0.45s",
    },
    {
      id: "ps_conduit_03_04a",
      pair: ["03", "04"],
      accentStage: "03",
      points: [
        [24, -36, 2.5],
        [44, -68, 2.5],
        [52, -88, 2.5],
      ],
      dur: "2.2s",
      begin: "0.8s",
    },
    {
      id: "ps_conduit_03_04b",
      pair: ["03", "04"],
      accentStage: "04",
      points: [
        [54, 16, 2.5],
        [86, 16, 2.5],
        [110, 8, 2.5],
      ],
      dur: "2.0s",
      begin: "1.1s",
    },
    {
      id: "ps_conduit_04a_05",
      pair: ["04", "05"],
      accentStage: "05",
      points: [
        [94, -112, 2.5],
        [136, -112, 2.5],
        [168, -116, 2.5],
      ],
      dur: "2.1s",
      begin: "1.35s",
    },
    {
      id: "ps_conduit_04b_05",
      pair: ["04", "05"],
      accentStage: "05",
      points: [
        [152, -26, 2.5],
        [176, -54, 2.5],
        [186, -86, 2.5],
      ],
      dur: "2.3s",
      begin: "0.25s",
    },
  ];

  const open01 = isStageOpen("01");
  const open02 = isStageOpen("02");
  const open03 = isStageOpen("03");
  const open05 = isStageOpen("05");

  return (
    <section
      aria-label="FIG 01 PULSESCOPE-01 Architecture Anatomy"
      className="anatomy-card"
    >
      {/* Editorial Header Strip */}
      <div className="anatomy-header">
        <div className="anatomy-title-group">
          <span
            className="anatomy-fig-badge mono"
            style={{
              backgroundColor: activeTheme.softBg,
              color: activeTheme.ink,
              borderColor: activeTheme.border,
            }}
          >
            FIG 01
          </span>
          <h2 className="anatomy-title mono">PULSESCOPE-01 · ARCHITECTURE</h2>
        </div>

        <button
          type="button"
          onClick={() => setExploded((prev) => !prev)}
          aria-pressed={exploded}
          className={`anatomy-explode-btn mono${exploded ? " is-active" : ""}`}
        >
          {exploded ? (
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M8 2.5L14 6L8 9.5L2 6L8 2.5Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <path
                d="M4 11.5L8 13.8L12 11.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M8 1.5L14.5 5L8 8.5L1.5 5L8 1.5Z"
                stroke="currentColor"
                strokeWidth="1.45"
                strokeLinejoin="round"
              />
              <path
                d="M1.5 8.5L8 12L14.5 8.5"
                stroke="currentColor"
                strokeWidth="1.45"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M1.5 11.5L8 15L14.5 11.5"
                stroke="currentColor"
                strokeWidth="1.45"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
          <span>{exploded ? "Satukan View" : "Explode View"}</span>
        </button>
      </div>

      {/* Subtle Warm Dot-Grid Architectural Canvas */}
      <div className="anatomy-stage">
        <svg
          viewBox="0 0 760 445"
          className="anatomy-svg"
          role="img"
          aria-label="Diagram arsitektur isometrik interaktif 5 stasiun PulseScope meliputi 01 SDK Collector, 02 Bulk Ingest, 03 TimescaleDB PostgreSQL, 04 SSRF-Safe Worker dan DNS pad, serta 05 Alert Dispatcher."
        >
          <defs>
            <linearGradient id="ingestGlowActive" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#DDD6FE" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.82" />
            </linearGradient>
            <linearGradient id="ingestGlowWarm" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FDBA74" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#F97316" stopOpacity="0.82" />
            </linearGradient>
          </defs>

          {/* ================================================================
              LAYER 1: BASE ARCHITECTURAL ISLANDS + CONTACT SHADOWS
              ================================================================ */}
          <g className="anatomy-layer">
            {/* Soft Contact Shadow underneath Islands (fades & shrinks on Explode View) */}
            <g
              className="anatomy-mech"
              style={{
                opacity: exploded ? 0.25 : 0.72,
                transform: exploded ? "scale(0.97)" : "scale(1)",
                transformOrigin: "376px 260px",
              }}
              aria-hidden="true"
            >
              {[
                { x: -190, y: -12, w: 162, d: 168 },
                { x: -48, y: -52, w: 118, d: 114 },
                { x: 14, y: -152, w: 94, d: 86 },
                { x: 96, y: -36, w: 84, d: 80 },
                { x: 152, y: -158, w: 92, d: 86 },
              ].map((sh, i) => (
                <polygon
                  key={`cshadow_${i}`}
                  points={pts([
                    [sh.x + 5, sh.y + 6, -19],
                    [sh.x + sh.w + 5, sh.y + 6, -19],
                    [sh.x + sh.w + 5, sh.y + sh.d + 6, -19],
                    [sh.x + 5, sh.y + sh.d + 6, -19],
                  ])}
                  fill="#141413"
                  fillOpacity={0.08}
                />
              ))}
            </g>

            {/* Connector Bridges */}
            <IsoBox x={-62} y={48} z={-12} w={54} d={42} h={12} topFill="#F5F2EC" leftFill="#EAE4DA" rightFill="#DFD7CB" strokeWidth={1.15} />
            <IsoBox x={8} y={-94} z={-12} w={46} d={58} h={12} topFill="#F5F2EC" leftFill="#EAE4DA" rightFill="#DFD7CB" strokeWidth={1.15} />
            <IsoBox x={56} y={-8} z={-12} w={56} d={44} h={12} topFill="#F5F2EC" leftFill="#EAE4DA" rightFill="#DFD7CB" strokeWidth={1.15} />
            <IsoBox x={104} y={-128} z={-12} w={68} d={42} h={12} topFill="#F5F2EC" leftFill="#EAE4DA" rightFill="#DFD7CB" strokeWidth={1.15} />
            <IsoBox x={152} y={-94} z={-12} w={42} d={68} h={12} topFill="#F5F2EC" leftFill="#EAE4DA" rightFill="#DFD7CB" strokeWidth={1.15} />

            {/* 5 Stepped Ceramic-White Architectural Base Islands */}
            <IsoBox x={-190} y={-12} z={-14} w={162} d={168} h={14} topFill="#FFFFFF" leftFill="#F0EBE3" rightFill="#E5DED3" strokeWidth={1.3} />
            <IsoBox x={-48} y={-52} z={-14} w={118} d={114} h={14} topFill="#FFFFFF" leftFill="#F0EBE3" rightFill="#E5DED3" strokeWidth={1.35} />
            <IsoBox x={14} y={-152} z={-14} w={94} d={86} h={14} topFill="#FFFFFF" leftFill="#F0EBE3" rightFill="#E5DED3" strokeWidth={1.3} />
            <IsoBox x={96} y={-36} z={-14} w={84} d={80} h={14} topFill="#FFFFFF" leftFill="#F0EBE3" rightFill="#E5DED3" strokeWidth={1.3} />
            <IsoBox x={152} y={-158} z={-14} w={92} d={86} h={14} topFill="#FFFFFF" leftFill="#F0EBE3" rightFill="#E5DED3" strokeWidth={1.3} />

            {/* Recessed Bay Footprint Pads (tinted by active stage color) */}
            {[
              { id: "01" as PulseStageId, x: -180, y: 0, w: 62, d: 54 },
              { id: "02" as PulseStageId, x: -88, y: 94, w: 54, d: 52 },
              { id: "03" as PulseStageId, x: -38, y: -42, w: 98, d: 94 },
              { id: "04" as PulseStageId, x: 26, y: -142, w: 70, d: 66 },
              { id: "04" as PulseStageId, x: 108, y: -24, w: 60, d: 56 },
              { id: "05" as PulseStageId, x: 164, y: -146, w: 68, d: 64 },
            ].map((bay, i) => {
              const active = selectedStage === bay.id;
              const th = STAGE_THEMES[bay.id];
              return (
                <polygon
                  key={`bay_${i}`}
                  points={pts([
                    [bay.x, bay.y, 0.3],
                    [bay.x + bay.w, bay.y, 0.3],
                    [bay.x + bay.w, bay.y + bay.d, 0.3],
                    [bay.x, bay.y + bay.d, 0.3],
                  ])}
                  fill={active ? th.softBg : "#FAF8F5"}
                  stroke={active ? th.accent : "#D6CFC4"}
                  strokeWidth={active ? 1.35 : 1}
                />
              );
            })}
          </g>

          {/* ================================================================
              EXPLODED DASHED BLUEPRINT PROJECTION GUIDE LINES
              ================================================================ */}
          {exploded && (
            <g className="anatomy-drop-lines" aria-hidden="true">
              {dropLinks.map((dl, idx) => {
                const [gx, gy] = iso(dl.base[0], dl.base[1], dl.base[2]);
                const [dx, dy] = EXPLODE_OFFSETS[dl.id];
                const active = selectedStage === dl.id;
                const accent = STAGE_THEMES[dl.id].accent;
                return (
                  <g key={`drop_${idx}`}>
                    <line
                      x1={gx}
                      y1={gy}
                      x2={gx + dx}
                      y2={gy + dy + 4}
                      stroke={active ? accent : "#A8A29E"}
                      strokeWidth={active ? 1.25 : 1}
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={gx}
                      cy={gy}
                      r={2.8}
                      fill={active ? accent : "#FFFFFF"}
                      stroke={active ? accent : "#78716C"}
                      strokeWidth={1.15}
                    />
                  </g>
                );
              })}
            </g>
          )}

          {/* ================================================================
              LAYER 2: LIVE FLOWING TELEMETRY CONDUITS & ANIMATED DATA PACKETS
              ================================================================ */}
          <g
            className="anatomy-mech"
            style={{ transform: `translate(0px, ${pipeLiftY}px)` }}
          >
            {conduits.map((c) => {
              const active = pipeActive(c.pair);
              const dPath = pathIso(c.points);
              const isStageMatch =
                selectedStage === c.pair[0] || selectedStage === c.pair[1];
              const strokeCol = isStageMatch
                ? STAGE_THEMES[selectedStage].accent
                : "#EA580C";
              return (
                <g key={c.id} opacity={active ? 1 : 0.45}>
                  {/* Soft Conduit Track */}
                  <path
                    id={c.id}
                    d={dPath}
                    fill="none"
                    stroke={strokeCol}
                    strokeOpacity={isStageMatch ? 0.24 : 0.14}
                    strokeWidth={isStageMatch ? 6.5 : 5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Flowing Dashed Telemetry Stream */}
                  <path
                    d={dPath}
                    fill="none"
                    stroke={strokeCol}
                    strokeWidth={isStageMatch ? 2.4 : 1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="6 6"
                    className={
                      isStageMatch ? "anatomy-pipe-flow is-fast" : "anatomy-pipe-flow"
                    }
                  />
                  {/* Continuous Glowing Data Packet Bead along Conduit Path */}
                  {!reducedMotion && (
                    <circle
                      r={isStageMatch ? 3.8 : 2.9}
                      fill="#FFFFFF"
                      stroke={strokeCol}
                      strokeWidth={1.7}
                    >
                      <animateMotion
                        dur={isStageMatch ? "1.35s" : c.dur}
                        begin={c.begin}
                        repeatCount="indefinite"
                      >
                        <mpath href={`#${c.id}`} />
                      </animateMotion>
                    </circle>
                  )}
                </g>
              );
            })}
          </g>

          {/* ================================================================
              LAYER 3: 5 HARDWARE STATIONS WITH MECHANICAL INTERNAL BREAKDOWN
              ================================================================ */}

          {/* ----------------------------------------------------------------
              STATION 01: SDK COLLECTOR (Blue #2563EB — Sliding Intake + Live Screen)
              ---------------------------------------------------------------- */}
          <g
            className="anatomy-mech anatomy-clickable"
            opacity={stageOpacity("01")}
            style={{ transform: `translate(${s01[0]}px, ${s01[1]}px)` }}
            onClick={() => onSelectStage("01")}
            onMouseEnter={() => onSelectStage("01")}
          >
            {/* Slim Desk Legs */}
            {[
              [-172, 8],
              [-132, 8],
              [-172, 36],
              [-132, 36],
            ].map(([lx, ly], idx) => (
              <IsoBox key={`leg_${idx}`} x={lx!} y={ly!} z={0} w={3} d={3} h={15} topFill="#57534E" leftFill="#2B2B29" rightFill="#3F3F3C" strokeWidth={0.9} />
            ))}
            {/* Ceramic-White Desk Tabletop */}
            <IsoBox x={-176} y={6} z={15} w={50} d={34} h={4} topFill="#FFFFFF" leftFill="#EDE8E0" rightFill="#DDD5C9" />
            {/* Minimalist Stool */}
            <IsoCylinder cx={-150} cy={48} z={0} rx={9} h={11} topFill="#F5F2EC" bodyFill="#E5DFD5" ringColor={open01 ? "#2563EB" : "#2B2B29"} />
            {/* Monitor Stand & Charcoal Widescreen Display */}
            <IsoBox x={-162} y={12} z={19} w={12} d={8} h={5} topFill="#3F3F3C" leftFill="#2B2B29" rightFill="#1C1917" />
            <IsoBox
              x={-170}
              y={10}
              z={24}
              w={28}
              d={5}
              h={20}
              topFill="#3F3F3C"
              leftFill={open01 ? "#1E3A8A" : "#2B2B29"}
              rightFill="#18181B"
              stroke={open01 ? "#2563EB" : "#2B2B29"}
            />
            {/* Animated Live Telemetry Code Bars inside Monitor */}
            {[40, 36, 32, 28].map((cz, i) => (
              <polyline
                key={`code_${cz}`}
                points={pts([
                  [-167, 15.3, cz],
                  [i % 2 === 0 ? -146 : -152, 15.3, cz],
                ])}
                stroke={
                  open01
                    ? i === 0
                      ? "#93C5FD"
                      : i === 2
                        ? "#F97316"
                        : "#EFF6FF"
                    : i === 0
                      ? "#F97316"
                      : "#E7E5E4"
                }
                strokeWidth={1.65}
                strokeLinecap="round"
                className={open01 ? `anatomy-code-pulse delay-${i}` : undefined}
              />
            ))}

            {/* Exposed Blue Bus Connector Rail behind Sliding Side Intake */}
            {open01 && (
              <polyline
                points={pts([
                  [-140, 24, 26],
                  [-154, 32, 26],
                ])}
                stroke="#2563EB"
                strokeWidth={2.2}
                strokeDasharray="3 2"
              />
            )}

            {/* Sliding Side Intake Module (slides outward -14px, +8px on hover/active/explode) */}
            <g
              className="anatomy-mech"
              style={{
                transform: open01 ? "translate(-14px, 8px)" : "translate(0px, 0px)",
              }}
            >
              <IsoBox
                x={-138}
                y={12}
                z={19}
                w={11}
                d={18}
                h={22}
                topFill={open01 ? "#EFF6FF" : "#FFFFFF"}
                leftFill="#EDE8E0"
                rightFill="#DDD5C9"
                stroke={open01 ? "#2563EB" : "#2B2B29"}
              />
              <polyline
                points={pts([
                  [-135, 30.3, 36],
                  [-130, 30.3, 36],
                ])}
                stroke={open01 ? "#2563EB" : "#F97316"}
                strokeWidth={2.4}
                strokeLinecap="round"
              />
              <circle
                cx={iso(-132.5, 30.3, 29)[0]}
                cy={iso(-132.5, 30.3, 29)[1]}
                r={2.2}
                fill={open01 ? "#2563EB" : "#A8A29E"}
                className={open01 ? "anatomy-pulse" : undefined}
              />
            </g>
          </g>

          {/* ----------------------------------------------------------------
              STATION 02: BULK INGEST (Purple #7C3AED — Lifting Lid + Zod Core)
              ---------------------------------------------------------------- */}
          <g
            className="anatomy-mech anatomy-clickable"
            opacity={stageOpacity("02")}
            style={{ transform: `translate(${s02[0]}px, ${s02[1]}px)` }}
            onClick={() => onSelectStage("02")}
            onMouseEnter={() => onSelectStage("02")}
          >
            {/* Base Housing & Recessed Dark Batch Chamber */}
            <IsoBox x={-82} y={98} z={0} w={44} d={44} h={6} topFill="#F5F2EC" leftFill="#E8E2D8" rightFill="#DDD5C9" />
            <IsoBox x={-79} y={101} z={6} w={38} d={38} h={14} topFill="#2B2B29" leftFill="#F0EBE3" rightFill="#E4DDD2" />

            {/* INTERNAL CAVITY REVEALED WHEN LID LIFTS: 3 Batch Buffer Blocks + Pulsing Zod Chip */}
            <g opacity={open02 ? 1 : 0.2}>
              {/* 3 Stacked Batch Buffer Blocks */}
              <IsoBox x={-76} y={104} z={17} w={10} d={10} h={6} topFill="#EDE9FE" leftFill="#C4B5FD" rightFill="#A78BFA" stroke="#5B21B6" strokeWidth={0.95} />
              <IsoBox x={-76} y={118} z={17} w={10} d={10} h={6} topFill="#EDE9FE" leftFill="#C4B5FD" rightFill="#A78BFA" stroke="#5B21B6" strokeWidth={0.95} />
              <IsoBox x={-62} y={124} z={17} w={10} d={10} h={6} topFill="#EDE9FE" leftFill="#C4B5FD" rightFill="#A78BFA" stroke="#5B21B6" strokeWidth={0.95} />

              {/* Center Glowing Zod Validator Chip */}
              <g className={open02 ? "anatomy-pulse" : undefined}>
                <IsoBox
                  x={-64}
                  y={108}
                  z={18}
                  w={16}
                  d={14}
                  h={6}
                  topFill="#7C3AED"
                  leftFill="#5B21B6"
                  rightFill="#6D28D9"
                  stroke="#DDD6FE"
                  strokeWidth={1.1}
                />
                {(() => {
                  const [zx, zy] = iso(-56, 115, 24.5);
                  return (
                    <text x={zx} y={zy + 2} textAnchor="middle" fill="#FFFFFF" fontSize="6" fontWeight="800" fontFamily="monospace">
                      ZOD
                    </text>
                  );
                })()}
              </g>
            </g>

            {/* Thin Vertical Lid Guide Lines when Lifted */}
            {open02 &&
              [
                [-73, 107],
                [-47, 133],
              ].map(([lx, ly], idx) => {
                const [gx, gy] = iso(lx!, ly!, 20);
                return (
                  <line
                    key={`lid_guide_${idx}`}
                    x1={gx}
                    y1={gy}
                    x2={gx}
                    y2={gy - 20}
                    stroke="#7C3AED"
                    strokeWidth={1}
                    strokeDasharray="2.5 2.5"
                    strokeOpacity={0.75}
                  />
                );
              })}

            {/* LIFTING TOP GATEWAY LID + TRANSLUCENT INTAKE CAP (translateY -20px) */}
            <g
              className="anatomy-mech"
              style={{
                transform: open02 ? "translate(0px, -20px)" : "translate(0px, 0px)",
              }}
            >
              <IsoBox x={-73} y={107} z={20} w={26} d={26} h={4} topFill="#2B2B29" leftFill="#1C1917" rightFill="#2B2B29" />
              <IsoBox
                x={-70}
                y={110}
                z={24}
                w={20}
                d={20}
                h={10}
                topFill={open02 ? "url(#ingestGlowActive)" : "url(#ingestGlowWarm)"}
                leftFill={open02 ? "#7C3AED" : "#F97316"}
                rightFill={open02 ? "#6D28D9" : "#EA580C"}
                stroke={open02 ? "#4C1D95" : "#9A3412"}
                strokeWidth={1.15}
                topOpacity={0.92}
              />
              {/* Floating Mini Batch Cube */}
              <IsoBox
                x={-65}
                y={114}
                z={38}
                w={5.5}
                d={5.5}
                h={5.5}
                topFill="#FFFFFF"
                leftFill={open02 ? "#C4B5FD" : "#FDBA74"}
                rightFill={open02 ? "#7C3AED" : "#F97316"}
                stroke={open02 ? "#4C1D95" : "#9A3412"}
                strokeWidth={0.95}
              />
            </g>
          </g>

          {/* ----------------------------------------------------------------
              STATION 03: POSTGRESQL · TIMESCALEDB (Orange #EA580C — Sliding Drawers + Layered Disks)
              ---------------------------------------------------------------- */}
          <g
            className="anatomy-mech anatomy-clickable"
            opacity={stageOpacity("03")}
            style={{ transform: `translate(${s03[0]}px, ${s03[1]}px)` }}
            onClick={() => onSelectStage("03")}
            onMouseEnter={() => onSelectStage("03")}
          >
            {/* Two Charcoal Blade Server Racks */}
            <IsoBox x={-30} y={-36} z={0} w={26} d={30} h={56} topFill="#3F3F3C" leftFill="#2B2B29" rightFill="#1C1917" />
            <IsoBox x={4} y={-36} z={0} w={26} d={30} h={56} topFill="#3F3F3C" leftFill="#2B2B29" rightFill="#1C1917" />

            {/* Static Blade Louvers on Racks */}
            {[12, 32, 44].map((rz) => (
              <g key={`rack_slot_${rz}`}>
                <polyline points={pts([[-26, -5.7, rz], [-9, -5.7, rz]])} stroke="#A8A29E" strokeWidth={1.15} />
                <polyline points={pts([[8, -5.7, rz], [25, -5.7, rz]])} stroke="#A8A29E" strokeWidth={1.15} />
                <circle cx={iso(-7, -5.7, rz)[0]} cy={iso(-7, -5.7, rz)[1]} r={1.5} fill="#F97316" />
                <circle cx={iso(27, -5.7, rz)[0]} cy={iso(27, -5.7, rz)[1]} r={1.5} fill="#F97316" />
              </g>
            ))}

            {/* 2 SLIDING SERVER BLADE DRAWERS (elevated upper rack bay z=36 so clearly visible above DB cylinders!) */}
            <g
              className="anatomy-mech"
              style={{
                transform: open03 ? "translate(-12px, 7px)" : "translate(0px, 0px)",
              }}
            >
              <IsoBox
                x={-27}
                y={-18}
                z={36}
                w={20}
                d={14}
                h={7}
                topFill="#57534E"
                leftFill="#EA580C"
                rightFill="#2B2B29"
                stroke="#141413"
                strokeWidth={1.05}
              />
              <IsoBox
                x={7}
                y={-18}
                z={36}
                w={20}
                d={14}
                h={7}
                topFill="#57534E"
                leftFill="#EA580C"
                rightFill="#2B2B29"
                stroke="#141413"
                strokeWidth={1.05}
              />
            </g>

            {/* FRONT-LEFT 3-TIER DATABASE CYLINDER STACK (Splits vertically exposing orange Hypertable Core!) */}
            <IsoCylinder cx={-8} cy={22} z={0} rx={15} h={13} ringColor="#EA580C" />

            {/* Internal Glowing Orange Hypertable Core 1 (visible between platter 1 & 2) */}
            {open03 && (
              <IsoCylinder
                cx={-8}
                cy={22}
                z={12}
                rx={7}
                h={14}
                topFill="#FDBA74"
                bodyFill="#F97316"
                ringColor="#FFF7ED"
                stroke="#9A3412"
              />
            )}

            {/* Middle Platter (lifts -12px) */}
            <g
              className="anatomy-mech"
              style={{ transform: open03 ? "translate(0px, -12px)" : "translate(0px, 0px)" }}
            >
              <IsoCylinder cx={-8} cy={22} z={14} rx={15} h={13} ringColor="#EA580C" />
            </g>

            {/* Internal Glowing Orange Hypertable Core 2 (visible between platter 2 & 3) */}
            {open03 && (
              <IsoCylinder
                cx={-8}
                cy={22}
                z={38}
                rx={7}
                h={13}
                topFill="#FDBA74"
                bodyFill="#F97316"
                ringColor="#FFF7ED"
                stroke="#9A3412"
              />
            )}

            {/* Top Platter (lifts -24px) */}
            <g
              className="anatomy-mech"
              style={{ transform: open03 ? "translate(0px, -24px)" : "translate(0px, 0px)" }}
            >
              <IsoCylinder cx={-8} cy={22} z={28} rx={15} h={12} ringColor="#EA580C" />
            </g>

            {/* FRONT-RIGHT 2-TIER DATABASE CYLINDER STACK (Splits vertically -14px exposing orange core) */}
            <IsoCylinder cx={32} cy={14} z={0} rx={15} h={13} ringColor="#EA580C" />
            {open03 && (
              <IsoCylinder
                cx={32}
                cy={14}
                z={12}
                rx={7}
                h={14}
                topFill="#FDBA74"
                bodyFill="#F97316"
                ringColor="#FFF7ED"
                stroke="#9A3412"
              />
            )}
            <g
              className="anatomy-mech"
              style={{ transform: open03 ? "translate(0px, -14px)" : "translate(0px, 0px)" }}
            >
              <IsoCylinder cx={32} cy={14} z={14} rx={15} h={13} ringColor="#EA580C" />
            </g>
          </g>

          {/* ----------------------------------------------------------------
              STATION 04: SSRF-SAFE WORKER (Rose #E11D48 — Lifting Shield + Radar + Sliding DNS Pad)
              ---------------------------------------------------------------- */}
          <g
            className="anatomy-mech anatomy-clickable"
            opacity={stageOpacity("04")}
            style={{ transform: `translate(${s04[0]}px, ${s04[1]}px)` }}
            onClick={() => onSelectStage("04")}
            onMouseEnter={() => onSelectStage("04")}
          >
            {/* 4A Upper Bay: Security Probe Pedestal + Expanding Radar Scan */}
            <IsoCylinder cx={60} cy={-110} z={0} rx={22} h={7} topFill="#F5F2EC" bodyFill="#E4DDD2" ringColor={open04 ? "#E11D48" : "#F97316"} />
            <IsoBox x={50} y={-120} z={7} w={20} d={20} h={28} topFill="#3F3F3C" leftFill="#2B2B29" rightFill="#1C1917" />

            {(() => {
              const [rx, ry] = iso(60, -110, 44);
              return (
                <g>
                  {/* Expanding Radar Scan Rings when active/exploded */}
                  {open04 && !reducedMotion && (
                    <>
                      <ellipse
                        cx={rx}
                        cy={ry - 4}
                        rx={16}
                        ry={9}
                        fill="none"
                        stroke="#E11D48"
                        strokeWidth={1.5}
                        className="anatomy-radar-ping"
                        style={{ transformOrigin: `${rx}px ${ry - 4}px` }}
                      />
                      <ellipse
                        cx={rx}
                        cy={ry - 4}
                        rx={16}
                        ry={9}
                        fill="none"
                        stroke="#E11D48"
                        strokeWidth={1.3}
                        className="anatomy-radar-ping delay-1"
                        style={{ transformOrigin: `${rx}px ${ry - 4}px` }}
                      />
                    </>
                  )}
                  <line x1={rx} y1={ry + 9} x2={rx} y2={ry - 2} stroke="#2B2B29" strokeWidth={2} />
                  <ellipse
                    cx={rx}
                    cy={ry - 4}
                    rx={13}
                    ry={7.5}
                    transform={`rotate(-18 ${rx} ${ry - 4})`}
                    fill="#FFFFFF"
                    stroke={open04 ? "#E11D48" : "#2B2B29"}
                    strokeWidth={1.35}
                  />
                  <circle cx={rx + 2} cy={ry - 7} r={2.3} fill={open04 ? "#E11D48" : "#F97316"} />
                </g>
              );
            })()}

            {/* Lifting 3D Security Shield Emblem (translateY -14px when active/exploded) */}
            <g
              className="anatomy-mech"
              style={{
                transform: open04 ? "translate(0px, -14px)" : "translate(0px, 0px)",
              }}
            >
              {(() => {
                const [sx, sy] = iso(78, -94, 22);
                const shFill = open04 ? "#E11D48" : "#F97316";
                const shStroke = open04 ? "#881337" : "#9A3412";
                return (
                  <g>
                    <path
                      d={`M ${sx} ${sy - 16} L ${sx + 13} ${sy - 10} L ${sx + 11} ${sy + 4} Q ${sx + 8} ${sy + 13} ${sx} ${sy + 18} Q ${sx - 8} ${sy + 13} ${sx - 11} ${sy + 4} L ${sx - 13} ${sy - 10} Z`}
                      fill={shFill}
                      stroke="#2B2B29"
                      strokeWidth={1.4}
                      strokeLinejoin="round"
                    />
                    <path
                      d={`M ${sx} ${sy - 11} L ${sx + 8} ${sy - 7} L ${sx + 7} ${sy + 3} Q ${sx + 5} ${sy + 9} ${sx} ${sy + 13} Q ${sx - 5} ${sy + 9} ${sx - 7} ${sy + 3} L ${sx - 8} ${sy - 7} Z`}
                      fill="#FFF1F2"
                      fillOpacity={0.94}
                      stroke={shStroke}
                      strokeWidth={0.9}
                    />
                    <path
                      d={`M ${sx - 3.5} ${sy + 1} L ${sx - 0.8} ${sy + 4} L ${sx + 4.5} ${sy - 3}`}
                      fill="none"
                      stroke={shFill}
                      strokeWidth={1.9}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })()}
            </g>

            {/* 4B Lower Bay: Exposed LOCKED Indicator Plate underneath Sliding DNS Pad */}
            {open04 && (
              <g>
                <polygon
                  points={pts([
                    [114, -18, 1],
                    [146, -18, 1],
                    [146, 14, 1],
                    [114, 14, 1],
                  ])}
                  fill="#FFF1F2"
                  stroke="#E11D48"
                  strokeWidth={1.15}
                />
                {(() => {
                  const [lx, ly] = iso(124, -8, 2);
                  return (
                    <g>
                      <circle cx={lx - 13} cy={ly - 1} r={2.4} fill="#E11D48" className="anatomy-pulse" />
                      <text x={lx - 8} y={ly + 1.5} fill="#9F1239" fontSize="6.4" fontWeight="800" fontFamily="monospace">
                        LOCKED
                      </text>
                    </g>
                  );
                })()}
              </g>
            )}

            {/* Sliding DNS Validation Pad (shifts +10px, +6px to reveal LOCKED LED) */}
            <g
              className="anatomy-mech"
              style={{
                transform: open04 ? "translate(10px, 6px)" : "translate(0px, 0px)",
              }}
            >
              <IsoBox x={116} y={-16} z={0} w={42} d={40} h={11} topFill="#FFFFFF" leftFill="#EDE8E0" rightFill="#DFD8CC" />
              <IsoBox
                x={124}
                y={-8}
                z={11}
                w={26}
                d={24}
                h={4}
                topFill="#2B2B29"
                leftFill="#1C1917"
                rightFill="#2B2B29"
                stroke={open04 ? "#E11D48" : "#F97316"}
                strokeWidth={1.4}
              />
              {(() => {
                const [dx, dy] = iso(137, 4, 15.5);
                return (
                  <text
                    x={dx}
                    y={dy + 2.5}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="8.5"
                    fontWeight="800"
                    fontFamily="monospace"
                    letterSpacing="0.06em"
                  >
                    DNS
                  </text>
                );
              })()}
            </g>
          </g>

          {/* ----------------------------------------------------------------
              STATION 05: ALERT DISPATCHER (Emerald #059669 — 3 Wave Loops + Floating DC/TG Badges)
              ---------------------------------------------------------------- */}
          <g
            className="anatomy-mech anatomy-clickable"
            opacity={stageOpacity("05")}
            style={{ transform: `translate(${s05[0]}px, ${s05[1]}px)` }}
            onClick={() => onSelectStage("05")}
            onMouseEnter={() => onSelectStage("05")}
          >
            <IsoBox x={176} y={-136} z={0} w={38} d={36} h={7} topFill="#F5F2EC" leftFill="#EAE4DA" rightFill="#DDD5C9" />

            {(() => {
              const b1 = iso(183, -128, 7);
              const b2 = iso(207, -128, 7);
              const b3 = iso(207, -106, 7);
              const b4 = iso(183, -106, 7);

              const m1 = iso(189, -122, 34);
              const m2 = iso(201, -122, 34);
              const m3 = iso(201, -112, 34);
              const m4 = iso(189, -112, 34);

              const apex = iso(195, -117, 68);
              const tip = iso(195, -117, 78);
              const waveCol = open05 ? "#059669" : "#F97316";

              return (
                <g stroke="#2B2B29" strokeLinecap="round" strokeLinejoin="round">
                  {/* Tapered 4-Leg Lattice Tower */}
                  <line x1={b1[0]} y1={b1[1]} x2={apex[0]} y2={apex[1]} strokeWidth={1.35} />
                  <line x1={b2[0]} y1={b2[1]} x2={apex[0]} y2={apex[1]} strokeWidth={1.5} />
                  <line x1={b3[0]} y1={b3[1]} x2={apex[0]} y2={apex[1]} strokeWidth={1.6} />
                  <line x1={b4[0]} y1={b4[1]} x2={apex[0]} y2={apex[1]} strokeWidth={1.5} />
                  <polygon points={`${m1[0]},${m1[1]} ${m2[0]},${m2[1]} ${m3[0]},${m3[1]} ${m4[0]},${m4[1]}`} fill="none" strokeWidth={1.2} />
                  <line x1={b4[0]} y1={b4[1]} x2={m3[0]} y2={m3[1]} strokeWidth={1.05} />
                  <line x1={b3[0]} y1={b3[1]} x2={m4[0]} y2={m4[1]} strokeWidth={1.05} />
                  <line x1={b3[0]} y1={b3[1]} x2={m2[0]} y2={m2[1]} strokeWidth={1.05} />
                  <line x1={b2[0]} y1={b2[1]} x2={m3[0]} y2={m3[1]} strokeWidth={1.05} />

                  {/* Mast Beacon */}
                  <line x1={apex[0]} y1={apex[1]} x2={tip[0]} y2={tip[1]} stroke="#2B2B29" strokeWidth={2} />
                  <circle cx={tip[0]} cy={tip[1]} r={3.8} fill={waveCol} stroke="#2B2B29" strokeWidth={1.2} />

                  {/* 3 Continuous Concentric Signal Wave Rings (scale + opacity loop) */}
                  {[0, 1, 2].map((wIdx) => (
                    <ellipse
                      key={`wave_${wIdx}`}
                      cx={tip[0]}
                      cy={tip[1] + 1}
                      rx={13}
                      ry={7}
                      fill="none"
                      stroke={waveCol}
                      strokeWidth={1.5}
                      className={
                        reducedMotion
                          ? undefined
                          : `anatomy-signal-wave wave-${wIdx}${open05 ? " is-fast" : ""}`
                      }
                      style={{ transformOrigin: `${tip[0]}px ${tip[1] + 1}px` }}
                    />
                  ))}

                  {/* Floating Mini Discord & Telegram Notification Badges (lift when active/exploded) */}
                  <g
                    className="anatomy-mech"
                    style={{
                      transform: open05 ? "translate(4px, -12px)" : "translate(0px, 0px)",
                    }}
                  >
                    <g transform={`translate(${tip[0] + 24}, ${tip[1] + 20})`}>
                      <rect
                        x={0}
                        y={0}
                        width={42}
                        height={18}
                        rx={9}
                        fill={open05 ? "#ECFDF5" : "#FFFFFF"}
                        stroke={open05 ? "#059669" : "#D6CFC4"}
                        strokeWidth={1.2}
                      />
                      <circle cx={9} cy={9} r={2.5} fill={open05 ? "#059669" : "#F97316"} stroke="none" />
                      <text x={15} y={12} fill="#141413" stroke="none" fontSize="7.4" fontWeight="700" fontFamily="monospace">
                        DC
                      </text>
                    </g>
                    <g transform={`translate(${tip[0] + 24}, ${tip[1] + 43})`}>
                      <rect
                        x={0}
                        y={0}
                        width={42}
                        height={18}
                        rx={9}
                        fill={open05 ? "#ECFDF5" : "#FFFFFF"}
                        stroke={open05 ? "#059669" : "#D6CFC4"}
                        strokeWidth={1.2}
                      />
                      <circle cx={9} cy={9} r={2.5} fill={open05 ? "#047857" : "#2B2B29"} stroke="none" />
                      <text x={15} y={12} fill="#141413" stroke="none" fontSize="7.4" fontWeight="700" fontFamily="monospace">
                        TG
                      </text>
                    </g>
                  </g>
                </g>
              );
            })()}
          </g>

          {/* ================================================================
              LAYER 4: 5 INTERACTIVE CALLOUT CARDS WITH COLOR-SYNCED LEADERS
              ================================================================ */}

          {/* [01] SDK COLLECTOR (Top-Left — Blue) */}
          {(() => {
            const active = selectedStage === "01";
            const th = STAGE_THEMES["01"];
            return (
              <g
                className="anatomy-clickable"
                onClick={() => onSelectStage("01")}
                onMouseEnter={() => onSelectStage("01")}
              >
                <polyline
                  points={`178,40 202,40 ${a01[0]},${a01[1]}`}
                  fill="none"
                  stroke={active ? th.accent : "#57534E"}
                  strokeWidth={active ? 1.6 : 1.1}
                />
                <circle cx={a01[0]} cy={a01[1]} r={3.6} fill={active ? th.accent : "#FFFFFF"} stroke={active ? th.accent : "#2B2B29"} strokeWidth={1.4} />
                <rect
                  x={14}
                  y={16}
                  width={164}
                  height={46}
                  rx={12}
                  fill={active ? th.softBg : "#FFFFFF"}
                  stroke={active ? th.accent : "#D6CFC4"}
                  strokeWidth={active ? 1.75 : 1.2}
                />
                <text x={25} y={35} fill={active ? th.ink : "#141413"} fontSize="9.5" fontWeight="800" fontFamily="monospace">
                  [01] SDK COLLECTOR
                </text>
                <text x={25} y={50} fill="#57534E" fontSize="8.2" fontWeight="600" fontFamily="monospace">
                  5 baris · 1500 ms
                </text>
              </g>
            );
          })()}

          {/* [02] BULK INGEST (Bottom-Left — Purple) */}
          {(() => {
            const active = selectedStage === "02";
            const th = STAGE_THEMES["02"];
            return (
              <g
                className="anatomy-clickable"
                onClick={() => onSelectStage("02")}
                onMouseEnter={() => onSelectStage("02")}
              >
                <polyline
                  points={`180,404 202,404 ${a02[0]},${a02[1]}`}
                  fill="none"
                  stroke={active ? th.accent : "#57534E"}
                  strokeWidth={active ? 1.6 : 1.1}
                />
                <circle cx={a02[0]} cy={a02[1]} r={3.6} fill={active ? th.accent : "#FFFFFF"} stroke={active ? th.accent : "#2B2B29"} strokeWidth={1.4} />
                <rect
                  x={14}
                  y={380}
                  width={166}
                  height={46}
                  rx={12}
                  fill={active ? th.softBg : "#FFFFFF"}
                  stroke={active ? th.accent : "#D6CFC4"}
                  strokeWidth={active ? 1.75 : 1.2}
                />
                <text x={25} y={399} fill={active ? th.ink : "#141413"} fontSize="9.5" fontWeight="800" fontFamily="monospace">
                  [02] BULK INGEST
                </text>
                <text x={25} y={414} fill="#57534E" fontSize="8.2" fontWeight="600" fontFamily="monospace">
                  18.273 ev/s · UNNEST
                </text>
              </g>
            );
          })()}

          {/* [03] TIMESCALEDB / PGSQL (Top-Center — Orange) */}
          {(() => {
            const active = selectedStage === "03";
            const th = STAGE_THEMES["03"];
            return (
              <g
                className="anatomy-clickable"
                onClick={() => onSelectStage("03")}
                onMouseEnter={() => onSelectStage("03")}
              >
                <polyline
                  points={`364,60 364,88 ${a03[0]},${a03[1]}`}
                  fill="none"
                  stroke={active ? th.accent : "#57534E"}
                  strokeWidth={active ? 1.6 : 1.1}
                />
                <circle cx={a03[0]} cy={a03[1]} r={3.6} fill={active ? th.accent : "#FFFFFF"} stroke={active ? th.accent : "#2B2B29"} strokeWidth={1.4} />
                <rect
                  x={266}
                  y={14}
                  width={196}
                  height={46}
                  rx={12}
                  fill={active ? th.softBg : "#FFFFFF"}
                  stroke={active ? th.accent : "#D6CFC4"}
                  strokeWidth={active ? 1.75 : 1.2}
                />
                <text x={277} y={33} fill={active ? th.ink : "#141413"} fontSize="9.5" fontWeight="800" fontFamily="monospace">
                  [03] POSTGRESQL · TSDB
                </text>
                <text x={277} y={48} fill="#57534E" fontSize="8.2" fontWeight="600" fontFamily="monospace">
                  {`p95 ${Math.round(p95Num)} ms · p99 ${Math.round(p99Num)} ms`}
                </text>
              </g>
            );
          })()}

          {/* [04] SSRF-SAFE WORKER (Bottom-Right-Center — Rose) */}
          {(() => {
            const active = selectedStage === "04";
            const th = STAGE_THEMES["04"];
            return (
              <g
                className="anatomy-clickable"
                onClick={() => onSelectStage("04")}
                onMouseEnter={() => onSelectStage("04")}
              >
                <polyline
                  points={`492,386 492,366 ${a04[0]},${a04[1]}`}
                  fill="none"
                  stroke={active ? th.accent : "#57534E"}
                  strokeWidth={active ? 1.6 : 1.1}
                />
                <circle cx={a04[0]} cy={a04[1]} r={3.6} fill={active ? th.accent : "#FFFFFF"} stroke={active ? th.accent : "#2B2B29"} strokeWidth={1.4} />
                <rect
                  x={400}
                  y={386}
                  width={184}
                  height={46}
                  rx={12}
                  fill={active ? th.softBg : "#FFFFFF"}
                  stroke={active ? th.accent : "#D6CFC4"}
                  strokeWidth={active ? 1.75 : 1.2}
                />
                <text x={411} y={405} fill={active ? th.ink : "#141413"} fontSize="9.5" fontWeight="800" fontFamily="monospace">
                  [04] SSRF-SAFE WORKER
                </text>
                <text x={411} y={420} fill="#57534E" fontSize="8.2" fontWeight="600" fontFamily="monospace">
                  DNS + redirect lock · 5s
                </text>
              </g>
            );
          })()}

          {/* [05] ALERT DISPATCHER (Top-Right — Emerald) */}
          {(() => {
            const active = selectedStage === "05";
            const th = STAGE_THEMES["05"];
            return (
              <g
                className="anatomy-clickable"
                onClick={() => onSelectStage("05")}
                onMouseEnter={() => onSelectStage("05")}
              >
                <polyline
                  points={`656,62 656,124 ${a05[0]},${a05[1]}`}
                  fill="none"
                  stroke={active ? th.accent : "#57534E"}
                  strokeWidth={active ? 1.6 : 1.1}
                />
                <circle cx={a05[0]} cy={a05[1]} r={3.6} fill={active ? th.accent : "#FFFFFF"} stroke={active ? th.accent : "#2B2B29"} strokeWidth={1.4} />
                <rect
                  x={568}
                  y={16}
                  width={178}
                  height={46}
                  rx={12}
                  fill={active ? th.softBg : "#FFFFFF"}
                  stroke={active ? th.accent : "#D6CFC4"}
                  strokeWidth={active ? 1.75 : 1.2}
                />
                <text x={579} y={35} fill={active ? th.ink : "#141413"} fontSize="9.5" fontWeight="800" fontFamily="monospace">
                  [05] ALERT DISPATCHER
                </text>
                <text x={579} y={50} fill="#57534E" fontSize="8.2" fontWeight="600" fontFamily="monospace">
                  Discord &amp; TG · 15m
                </text>
              </g>
            );
          })()}
        </svg>
      </div>

      {/* Bottom 5-Stage Color-Synchronized Pill Tabs */}
      <div className="anatomy-tabs-wrap">
        <div
          role="tablist"
          aria-label="Pilih stasiun arsitektur PULSESCOPE-01"
          className="anatomy-tablist mono"
        >
          {STAGE_ORDER.map((id) => {
            const active = selectedStage === id;
            const th = STAGE_THEMES[id];
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectStage(id)}
                onMouseEnter={() => onSelectStage(id)}
                className={`anatomy-tab${active ? " is-active" : ""}`}
                style={
                  active
                    ? {
                        backgroundColor: th.solidBg,
                        borderColor: th.solidBg,
                        color: "#FFFFFF",
                      }
                    : undefined
                }
              >
                {stageMeta[id].shortTab}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Column Live Telemetry Strip: STAGE | METRIC | STATUS (Color-Synced WCAG >= 4.5:1) */}
      <div className="anatomy-strip mono num">
        <div className="anatomy-strip-cell">
          <div className="anatomy-strip-label">STAGE</div>
          <div className="anatomy-strip-value">{currentMeta.label}</div>
        </div>
        <div className="anatomy-strip-cell">
          <div className="anatomy-strip-label">METRIC</div>
          <div className="anatomy-strip-value">{currentMeta.metric}</div>
        </div>
        <div
          className="anatomy-strip-cell is-status"
          style={{ backgroundColor: activeTheme.solidBg }}
        >
          <div className="anatomy-strip-label" style={{ color: "rgba(255,255,255,0.82)" }}>
            STATUS
          </div>
          <div className="anatomy-strip-value" style={{ color: "#FFFFFF" }}>
            {currentMeta.status}
          </div>
        </div>
      </div>

      {/* Color-Keyed 5-Module Legend & Keyboard Shortcut Hint */}
      <div className="anatomy-footer mono">
        <div className="anatomy-legend-items">
          {(
            [
              { id: "01", label: "SDK" },
              { id: "02", label: "Ingest" },
              { id: "03", label: "PGSQL" },
              { id: "04", label: "Guard" },
              { id: "05", label: "Alert" },
            ] as const
          ).map((item) => (
            <span key={item.id} className="anatomy-legend-item">
              <span
                className="anatomy-dot"
                style={{ backgroundColor: STAGE_THEMES[item.id].accent }}
                aria-hidden="true"
              />
              {item.label}
            </span>
          ))}
        </div>
        <span className="anatomy-kbd-hint">← / → atau E (Explode)</span>
      </div>
    </section>
  );
}
