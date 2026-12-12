"use client";

import Link from "next/link";
import { useState } from "react";
import { AddTargetWizardModal } from "./AddTargetWizardModal";
import {
  PulseScopeDeckFigure,
  STAGE_THEMES,
  type PulseDeckTelemetry,
  type PulseStageId,
} from "./PulseScopeDeckFigure";

const LANDING_SDK_SNIPPET = `import {
  createPulseScopeClient, createExpressMiddleware,
} from "@pulsescope/sdk-node";
const pulse = createPulseScopeClient({
  collectorUrl: "http://localhost:3000/api/ingest",
  apiKey: process.env.PULSESCOPE_API_KEY!,
});
app.use(createExpressMiddleware(pulse));`;

const STAGE_COPY: Record<
  PulseStageId,
  {
    eyebrow: string;
    titleLead: string;
    titleAccent: string;
    description: string;
    bullet: string;
  }
> = {
  "01": {
    eyebrow: "01 · SDK COLLECTOR",
    titleLead: "Tangkap latensi API,",
    titleAccent: "tanpa ganggu traffic.",
    description:
      "Middleware @pulsescope/sdk-node mencatat durasi request dengan performance.now(), menormalisasi angka atau UUID ke :id, dan mengirim batch tiap 5 detik atau 25 event.",
    bullet: "Timeout 1500 ms dengan drop aman bila collector sedang offline.",
  },
  "02": {
    eyebrow: "02 · BULK INGESTION",
    titleLead: "Telan 18,2 ribu event,",
    titleAccent: "dalam satu detik.",
    description:
      "POST /api/ingest memvalidasi skema Zod dan hash SHA-256 constant-time untuk header x-api-key lalu menyimpan batch lewat satu query UNNEST ke PostgreSQL.",
    bullet: "Teruji 30 VUs selama 30 detik: 548.425 event tersimpan dengan 0,00% error.",
  },
  "03": {
    eyebrow: "03 · POSTGRESQL PERCENTILE_CONT",
    titleLead: "Hitung p50, p95, p99,",
    titleAccent: "langsung di database.",
    description:
      "Agregasi deret waktu 15m hingga 24h dan pengurutan endpoint terlambat dieksekusi langsung di PostgreSQL melalui percentile_cont tanpa memuat baris mentah ke Node.js.",
    bullet: "Seluruh 4 grafik SVG di /dashboard berjalan ringan tanpa library chart eksternal.",
  },
  "04": {
    eyebrow: "04 · SSRF-SAFE WORKER",
    titleLead: "Health check terjadwal,",
    titleAccent: "kebal bypass SSRF.",
    description:
      "Worker memeriksa target dengan AbortController 5 detik, memblokir IP privat dan 169.254.169.254, serta memvalidasi ulang DNS pada setiap redirect manual.",
    bullet: "Proteksi yang sama aktif di worker maupun tombol uji ping langsung pada wizard.",
  },
  "05": {
    eyebrow: "05 · ALERT ANTI-SPAM",
    titleLead: "Kirim alert akurat,",
    titleAccent: "nol spam notifikasi.",
    description:
      "Insiden terbuka setelah 2 kegagalan health check beruntun atau 3 pelanggaran p95, ditahan cooldown 15 menit, lalu mengirim durasi downtime otomatis saat pulih.",
    bullet: "Allowlist domain ketat ke Discord dan Telegram, tervalidasi 40/40 unit test Vitest.",
  },
};

export function LandingTourClient({
  telemetry,
  adminAuthRequired = false,
}: {
  telemetry: PulseDeckTelemetry;
  adminAuthRequired?: boolean;
}) {
  const [selectedStage, setSelectedStage] = useState<PulseStageId>("03");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [copiedSdk, setCopiedSdk] = useState(false);

  const activeCopy = STAGE_COPY[selectedStage];
  const activeTheme = STAGE_THEMES[selectedStage];
  const snippet = LANDING_SDK_SNIPPET;

  const handleCopySdk = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedSdk(true);
      setTimeout(() => setCopiedSdk(false), 2000);
    } catch {
      setCopiedSdk(false);
    }
  };

  return (
    <div className="landing-anatomy-shell">
      <div className="landing-anatomy-grid">
        {/* Left Editorial Architecture Briefing + Prominent CTAs */}
        <div className="landing-copy-col">
          <div className="eyebrow mono" style={{ color: activeTheme.ink }}>
            {activeCopy.eyebrow}
          </div>
          <h1 className="landing-hero-title">
            {activeCopy.titleLead}
            <br />
            <span className="accent-word" style={{ color: activeTheme.accent }}>
              {activeCopy.titleAccent}
            </span>
          </h1>
          <p className="landing-hero-desc">{activeCopy.description}</p>

          <div className="landing-proof-strip mono num" aria-label="Metrik terukur PulseScope">
            <div className="landing-proof-cell">
              <div className="landing-proof-val">18.273/d</div>
              <div className="landing-proof-key">INGEST EV/S</div>
            </div>
            <div className="landing-proof-cell">
              <div className="landing-proof-val">83,8 ms</div>
              <div className="landing-proof-key">INGEST P99</div>
            </div>
            <div className="landing-proof-cell">
              <div className="landing-proof-val">40 / 40</div>
              <div className="landing-proof-key">UNIT TESTS</div>
            </div>
          </div>

          <p
            className="landing-spec-note mono"
            style={{
              backgroundColor: activeTheme.softBg,
              borderColor: activeTheme.border,
            }}
          >
            {activeCopy.bullet}
          </p>

          <div className="tour-cta-row">
            <Link href="/dashboard" className="btn btn-primary">
              Buka Dashboard <span aria-hidden="true">→</span>
            </Link>
            <button
              type="button"
              className="btn"
              onClick={() => setWizardOpen(true)}
            >
              + Tambah Target
            </button>
          </div>

          <div className="landing-sdk-box">
            <div className="landing-sdk-head mono">
              <span>SDK QUICKSTART · 5 BARIS</span>
              <button
                type="button"
                className="landing-sdk-copy mono"
                onClick={handleCopySdk}
              >
                {copiedSdk ? "TERSALIN" : "SALIN"}
              </button>
            </div>
            <pre className="landing-sdk-pre mono">{snippet}</pre>
          </div>
        </div>

        {/* Right Interactive Anatomy Instrument Card (FIG 01) */}
        <div className="landing-figure-col">
          <PulseScopeDeckFigure
            telemetry={telemetry}
            selectedStage={selectedStage}
            onSelectStage={setSelectedStage}
          />
        </div>
      </div>

      <AddTargetWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        adminAuthRequired={adminAuthRequired}
      />
    </div>
  );
}
