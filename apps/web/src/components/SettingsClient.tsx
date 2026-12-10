"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { DirectPingResult, ServiceOverviewItem } from "@/lib/dashboard";
import { formatMs } from "@/lib/format";
import { buildSdkSnippet } from "./States";
import { ServiceStatusBadge } from "./StatusBadge";

interface CreatedKeyBanner {
  serviceName: string;
  serviceId: string;
  apiKey: string;
  notice: string;
}

export function SettingsClient({
  initialServices,
}: {
  initialServices: ServiceOverviewItem[];
}) {
  const [services, setServices] = useState<ServiceOverviewItem[]>(initialServices);
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [healthPath, setHealthPath] = useState("/api/health");
  const [checkIntervalSec, setCheckIntervalSec] = useState("30");
  const [latencyThresholdMs, setLatencyThresholdMs] = useState("500");
  const [alertWebhookUrl, setAlertWebhookUrl] = useState("");

  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<DirectPingResult | null>(null);
  const [pingError, setPingError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdKey, setCreatedKey] = useState<CreatedKeyBanner | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const handleTestPing = async () => {
    setPingError(null);
    setPingResult(null);

    if (!baseUrl.trim()) {
      setPingError("Isi Base URL terlebih dahulu sebelum menjalankan uji health check.");
      return;
    }

    setPinging(true);
    try {
      const response = await fetch("/api/services/test-ping", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          baseUrl: baseUrl.trim(),
          healthPath: healthPath.trim() || "/api/health",
        }),
      });
      const data = (await response.json()) as Partial<DirectPingResult> & { error?: string };
      if (!response.ok && typeof data.blockedBySsrf !== "boolean") {
        setPingError(data.error ?? "Gagal menjalankan uji health check.");
        return;
      }
      setPingResult(data as DirectPingResult);
    } catch {
      setPingError("Gagal menghubungi server PulseScope untuk uji health check.");
    } finally {
      setPinging(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/services", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          baseUrl: baseUrl.trim(),
          healthPath: healthPath.trim() || "/api/health",
          checkIntervalSec: Number(checkIntervalSec),
          latencyThresholdMs: Number(latencyThresholdMs),
          alertWebhookUrl: alertWebhookUrl.trim() || undefined,
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        apiKey?: string;
        notice?: string;
        service?: {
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
      };

      if (!response.ok || !data.service || !data.apiKey) {
        setSubmitError(data.error ?? "Gagal mendaftarkan target API baru.");
        return;
      }

      setCreatedKey({
        serviceName: data.service.name,
        serviceId: data.service.id,
        apiKey: data.apiKey,
        notice:
          data.notice ??
          "API key ini hanya tampil satu kali karena server hanya menyimpan hash SHA-256.",
      });
      setCopiedKey(false);

      const addedItem: ServiceOverviewItem = {
        ...data.service,
        status: "UNKNOWN",
        uptime24hPct: null,
        totalChecks24h: 0,
        latestCheckUp: null,
        latestCheckStatus: null,
        latestCheckMs: null,
        latestCheckedAt: null,
        p50Ms1h: null,
        p95Ms1h: null,
        p99Ms1h: null,
        errorRate5xx1h: null,
        totalRequests1h: 0,
        openIncidentCount: 0,
      };
      setServices((prev) => [addedItem, ...prev]);

      setName("");
      setBaseUrl("");
      setHealthPath("/api/health");
      setCheckIntervalSec("30");
      setLatencyThresholdMs("500");
      setAlertWebhookUrl("");
      setPingResult(null);
    } catch {
      setSubmitError("Terjadi gangguan jaringan saat menyimpan target baru.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyApiKey = async () => {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey.apiKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2500);
    } catch {
      setCopiedKey(false);
    }
  };

  return (
    <div className="section-stack">
      {createdKey && (
        <section
          className="card"
          role="region"
          aria-live="polite"
          aria-label="API Key baru satu kali tampil"
        >
          <div className="card-body">
            <div className="notice-box is-warning">
              <h2 className="card-title" style={{ color: "inherit", marginBottom: 6 }}>
                API Key untuk {createdKey.serviceName} berhasil dibuat
              </h2>
              <p style={{ margin: "0 0 8px" }}>{createdKey.notice}</p>

              <div className="api-key-box">
                <code className="mono api-key-value">{createdKey.apiKey}</code>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleCopyApiKey}
                >
                  {copiedKey ? "API Key Tersalin" : "Salin API Key"}
                </button>
              </div>

              <pre className="code-block mono" aria-label="Cuplikan integrasi SDK">
                {buildSdkSnippet(createdKey.apiKey)}
              </pre>

              <div className="form-actions">
                <Link
                  href={`/services/${createdKey.serviceId}`}
                  className="btn btn-primary"
                >
                  Buka Detail Layanan
                </Link>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setCreatedKey(null)}
                >
                  Tutup Panel Key
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="card" aria-label="Form tambah target layanan API">
        <div className="card-header">
          <div>
            <h2 className="card-title">Tambah Target API Baru</h2>
            <p className="card-caption">
              Semua URL divalidasi oleh proteksi SSRF sebelum diuji maupun disimpan.
            </p>
          </div>
        </div>

        <form className="card-body" onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="svc-name" className="field-label">
                Nama Layanan
              </label>
              <input
                id="svc-name"
                type="text"
                className="input"
                placeholder="Contoh: BE-JAMPLUS Production"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="svc-base-url" className="field-label">
                Base URL
              </label>
              <input
                id="svc-base-url"
                type="url"
                className="input mono"
                placeholder="https://api.domain-anda.com"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                required
              />
              <span className="field-hint">
                Wajib HTTPS di produksi. Target localhost hanya aktif saat ALLOW_LOCAL_TARGETS=true di development.
              </span>
            </div>

            <div className="field">
              <label htmlFor="svc-health-path" className="field-label">
                Health Check Path
              </label>
              <input
                id="svc-health-path"
                type="text"
                className="input mono"
                placeholder="/api/health"
                value={healthPath}
                onChange={(e) => setHealthPath(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="svc-interval" className="field-label">
                Interval Cek (detik)
              </label>
              <input
                id="svc-interval"
                type="number"
                min={10}
                max={3600}
                className="input num"
                value={checkIntervalSec}
                onChange={(e) => setCheckIntervalSec(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="svc-threshold" className="field-label">
                Ambang Latensi p95 (ms)
              </label>
              <input
                id="svc-threshold"
                type="number"
                min={50}
                max={60000}
                className="input num"
                value={latencyThresholdMs}
                onChange={(e) => setLatencyThresholdMs(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="svc-webhook" className="field-label">
                Webhook Alert Discord / Telegram (Opsional)
              </label>
              <input
                id="svc-webhook"
                type="url"
                className="input mono"
                placeholder="https://discord.com/api/webhooks/..."
                value={alertWebhookUrl}
                onChange={(e) => setAlertWebhookUrl(e.target.value)}
              />
              <span className="field-hint">
                Hanya domain resmi discord.com, discordapp.com, atau api.telegram.org yang diizinkan.
              </span>
            </div>
          </div>

          {pingError && (
            <div className="notice-box is-error" role="alert" style={{ marginTop: 14 }}>
              {pingError}
            </div>
          )}

          {pingResult && (
            <div
              className={`notice-box ${pingResult.isUp ? "is-success" : "is-error"}`}
              role="status"
              aria-live="polite"
              style={{ marginTop: 14 }}
            >
              <strong>
                {pingResult.isUp
                  ? `Health Check Berhasil (HTTP ${pingResult.httpStatus})`
                  : pingResult.blockedBySsrf
                    ? "Permintaan Diblokir Proteksi SSRF"
                    : "Health Check Gagal"}
              </strong>
              <div className="num" style={{ marginTop: 4 }}>
                Target: <span className="mono">{pingResult.targetUrl}</span> · Respon:{" "}
                {formatMs(pingResult.responseMs)}
                {pingResult.errorMessage ? ` · ${pingResult.errorMessage}` : ""}
              </div>
            </div>
          )}

          {submitError && (
            <div className="notice-box is-error" role="alert" style={{ marginTop: 14 }}>
              {submitError}
            </div>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="btn"
              disabled={pinging || submitting}
              onClick={handleTestPing}
            >
              {pinging ? "Menguji Target..." : "Uji Health Check Langsung"}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Menyimpan..." : "Simpan Target & Buat API Key"}
            </button>
          </div>
        </form>
      </section>

      <section className="card" aria-label="Daftar target layanan terdaftar">
        <div className="card-header">
          <div>
            <h2 className="card-title">Layanan Terdaftar</h2>
            <p className="card-caption">
              Hanya prefix API key yang ditampilkan karena nilai mentah di-hash dengan SHA-256.
            </p>
          </div>
          <span className="card-caption num">{services.length} layanan</span>
        </div>

        {services.length === 0 ? (
          <div className="card-body">
            <p className="card-caption" style={{ margin: 0 }}>
              Belum ada target API terdaftar. Gunakan formulir di atas untuk menambahkan layanan
              pertama Anda.
            </p>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Layanan</th>
                <th>Status</th>
                <th>Prefix Key</th>
                <th className="align-right">Interval</th>
                <th className="align-right">Ambang p95</th>
                <th>Alert</th>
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
                  <td data-label="Prefix Key" className="mono">
                    {svc.apiKeyPrefix}…
                  </td>
                  <td data-label="Interval" className="align-right num">
                    {svc.checkIntervalSec}s
                  </td>
                  <td data-label="Ambang p95" className="align-right num">
                    {svc.latencyThresholdMs} ms
                  </td>
                  <td data-label="Alert">
                    {svc.hasWebhook ? "Webhook aktif" : "Belum diatur"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
