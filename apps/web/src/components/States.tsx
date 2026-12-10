"use client";

import Link from "next/link";
import { useState } from "react";

export function buildSdkSnippet(apiKey = "ps_live_GANTI_DENGAN_API_KEY_ANDA"): string {
  return [
    `import { createPulseScopeClient, createExpressMiddleware } from "@pulsescope/sdk-node";`,
    `const pulse = createPulseScopeClient({`,
    `  collectorUrl: "http://localhost:3000/api/ingest",`,
    `  apiKey: "${apiKey}",`,
    `});`,
    `app.use(createExpressMiddleware(pulse));`,
  ].join("\n");
}

export function SdkQuickstartEmptyState({
  title,
  description,
  apiKey,
  showSettingsCta = true,
}: {
  title: string;
  description: string;
  apiKey?: string;
  showSettingsCta?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const snippet = buildSdkSnippet(apiKey);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="empty-state">
      <h3 className="empty-title">{title}</h3>
      <p className="empty-desc">{description}</p>

      <pre className="code-block mono" aria-label="Contoh pemasangan SDK PulseScope">
        {snippet}
      </pre>

      <div className="form-actions">
        <button type="button" className="btn" onClick={handleCopy}>
          {copied ? "Cuplikan Tersalin" : "Salin Cuplikan SDK"}
        </button>
        {showSettingsCta && (
          <Link href="/settings" className="btn btn-primary">
            Tambah Target API
          </Link>
        )}
      </div>
    </div>
  );
}

export function DatabaseErrorState({
  title = "Koneksi database PostgreSQL terputus",
  detail,
}: {
  title?: string;
  detail?: string;
}) {
  return (
    <section className="card" role="alert" aria-live="assertive">
      <div className="card-body">
        <div className="notice-box is-error">
          <h2 className="card-title" style={{ color: "inherit", marginBottom: 6 }}>
            {title}
          </h2>
          <p style={{ margin: "0 0 10px" }}>
            {detail ??
              "PulseScope tidak dapat membaca data metrik karena PostgreSQL belum berjalan atau DATABASE_URL belum cocok."}
          </p>
          <p className="mono" style={{ margin: 0, fontSize: 13 }}>
            Periksa layanan database lalu muat ulang halaman ini.
          </p>
        </div>
        <div className="form-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Muat Ulang Halaman
          </button>
          <Link href="/api/health" className="btn">
            Cek Status /api/health
          </Link>
        </div>
      </div>
    </section>
  );
}

export function DashboardSkeleton({ title = "Memuat data observability..." }: { title?: string }) {
  return (
    <div className="section-stack" aria-busy="true" aria-label={title}>
      <div className="page-header">
        <div style={{ width: "100%", maxWidth: 360 }}>
          <div className="skeleton-bar" style={{ height: 24, width: "65%", marginBottom: 10 }} />
          <div className="skeleton-bar" style={{ height: 14, width: "90%" }} />
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="skeleton-bar" style={{ height: 16, width: 220 }} />
        </div>
        {[0, 1, 2, 3].map((row) => (
          <div className="skeleton-row" key={row}>
            <div className="skeleton-bar" style={{ width: "80%" }} />
            <div className="skeleton-bar" style={{ width: "55%" }} />
            <div className="skeleton-bar" style={{ width: "50%" }} />
            <div className="skeleton-bar" style={{ width: "45%" }} />
          </div>
        ))}
      </div>
    </div>
  );
}
