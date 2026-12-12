"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { DirectPingResult, ServiceOverviewItem } from "@/lib/dashboard";
import { formatMs } from "@/lib/format";
import { buildSdkSnippet } from "./States";

const WIZARD_STEPS = [
  { step: 1, title: "Detail Layanan", subtitle: "Tentukan nama layanan, base URL, dan endpoint health check." },
  { step: 2, title: "Uji Health Check", subtitle: "Jalankan ping langsung dengan proteksi SSRF sebelum menyimpan." },
  { step: 3, title: "Alert & Ambang", subtitle: "Atur interval cek, ambang p95, dan webhook Discord atau Telegram." },
  { step: 4, title: "API Key & SDK", subtitle: "Simpan API key satu kali tampil lalu pasang middleware 5 baris." },
] as const;

interface AddTargetWizardModalProps {
  open: boolean;
  onClose: () => void;
  onServiceCreated?: (service: ServiceOverviewItem) => void;
  adminAuthRequired?: boolean;
  adminToken?: string;
  onAdminTokenChange?: (token: string) => void;
}

export function AddTargetWizardModal({
  open,
  onClose,
  onServiceCreated,
  adminAuthRequired = false,
  adminToken: externalAdminToken,
  onAdminTokenChange,
}: AddTargetWizardModalProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [healthPath, setHealthPath] = useState("/api/health");
  const [checkIntervalSec, setCheckIntervalSec] = useState("30");
  const [latencyThresholdMs, setLatencyThresholdMs] = useState("500");
  const [alertWebhookUrl, setAlertWebhookUrl] = useState("");
  const [internalAdminToken, setInternalAdminToken] = useState("");

  const effectiveAdminToken =
    externalAdminToken !== undefined ? externalAdminToken : internalAdminToken;
  const updateAdminToken = (nextValue: string) => {
    setInternalAdminToken(nextValue);
    onAdminTokenChange?.(nextValue);
  };

  const [stepError, setStepError] = useState<string | null>(null);
  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<DirectPingResult | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [createdKey, setCreatedKey] = useState<{
    serviceId: string;
    serviceName: string;
    apiKey: string;
    notice: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const resetAndClose = () => {
    setStep(1);
    setName("");
    setBaseUrl("");
    setHealthPath("/api/health");
    setCheckIntervalSec("30");
    setLatencyThresholdMs("500");
    setAlertWebhookUrl("");
    setStepError(null);
    setPingResult(null);
    setCreatedKey(null);
    setCopiedKey(false);
    onClose();
  };

  const handleNextFromStep1 = () => {
    setStepError(null);
    if (name.trim().length < 2) {
      setStepError("Nama layanan minimal 2 karakter.");
      return;
    }
    try {
      new URL(baseUrl.trim());
    } catch {
      setStepError("Masukkan Base URL lengkap, misalnya https://api.domain.com.");
      return;
    }
    setStep(2);
  };

  const handleLivePing = async () => {
    setStepError(null);
    setPingResult(null);
    setPinging(true);
    try {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (effectiveAdminToken.trim()) {
        headers["x-admin-token"] = effectiveAdminToken.trim();
      }
      const response = await fetch("/api/services/test-ping", {
        method: "POST",
        headers,
        body: JSON.stringify({
          baseUrl: baseUrl.trim(),
          healthPath: healthPath.trim() || "/api/health",
        }),
      });
      const data = (await response.json()) as Partial<DirectPingResult> & { error?: string };
      if (!response.ok && typeof data.blockedBySsrf !== "boolean") {
        setStepError(data.error ?? "Gagal menjalankan uji health check.");
        return;
      }
      setPingResult(data as DirectPingResult);
    } catch {
      setStepError("Gagal menghubungi server PulseScope untuk uji health check.");
    } finally {
      setPinging(false);
    }
  };

  const handleCreateService = async (event?: FormEvent) => {
    event?.preventDefault();
    setStepError(null);
    setSubmitting(true);

    try {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (effectiveAdminToken.trim()) {
        headers["x-admin-token"] = effectiveAdminToken.trim();
      }
      const response = await fetch("/api/services", {
        method: "POST",
        headers,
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
        setStepError(data.error ?? "Gagal menyimpan target API baru.");
        return;
      }

      setCreatedKey({
        serviceId: data.service.id,
        serviceName: data.service.name,
        apiKey: data.apiKey,
        notice:
          data.notice ??
          "API key ini hanya tampil satu kali karena server hanya menyimpan hash SHA-256.",
      });

      onServiceCreated?.({
        ...data.service,
        status: pingResult?.isUp ? "UP" : "UNKNOWN",
        uptime24hPct: null,
        totalChecks24h: 0,
        latestCheckUp: pingResult?.isUp ?? null,
        latestCheckStatus: pingResult?.httpStatus ?? null,
        latestCheckMs: pingResult?.responseMs ?? null,
        latestCheckedAt: null,
        p50Ms1h: null,
        p95Ms1h: null,
        p99Ms1h: null,
        errorRate5xx1h: null,
        totalRequests1h: 0,
        openIncidentCount: 0,
      });

      setStep(4);
    } catch {
      setStepError("Terjadi gangguan jaringan saat menyimpan target baru.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyKey = async () => {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey.apiKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2500);
    } catch {
      setCopiedKey(false);
    }
  };

  const currentMeta = WIZARD_STEPS[step - 1]!;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div
        className="wizard-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wizard-modal-title"
      >
        {/* Left Dark Sidebar */}
        <aside className="wizard-sidebar">
          <div>
            <div className="wizard-preview-box">
              <div className="wizard-sidebar-eyebrow">PULSESCOPE WIZARD</div>
              <h2 id="wizard-modal-title" className="wizard-sidebar-title">
                Tambah Target API
              </h2>
            </div>

            <ol className="wizard-steps" aria-label="Tahapan penambahan target">
              {WIZARD_STEPS.map((item) => {
                const isDone = step > item.step || (step === 4 && item.step === 4);
                const isActive = step === item.step;
                return (
                  <li
                    key={item.step}
                    className={`wizard-step-item${isActive ? " is-active" : ""}${
                      isDone ? " is-done" : ""
                    }`}
                  >
                    <span className="wizard-step-circle num" aria-hidden="true">
                      {isDone && !isActive ? "✓" : item.step}
                    </span>
                    <span>
                      {item.step}. {item.title}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="wizard-summary">
            <div className="wizard-summary-row">
              <span className="wizard-summary-label">Layanan</span>
              <span className="wizard-summary-val">{name.trim() || "Belum diisi"}</span>
            </div>
            <div className="wizard-summary-row">
              <span className="wizard-summary-label">Endpoint</span>
              <span className="wizard-summary-val mono">
                {baseUrl.trim() ? `${baseUrl.trim().replace(/\/+$/, "")}${healthPath}` : "-"}
              </span>
            </div>
            <div className="wizard-summary-row">
              <span className="wizard-summary-label">Ambang p95</span>
              <span className="wizard-summary-val num">{latencyThresholdMs || 500} ms</span>
            </div>
            <div className="wizard-summary-row">
              <span className="wizard-summary-label">Interval</span>
              <span className="wizard-summary-val num">{checkIntervalSec || 30} detik</span>
            </div>
            <div className="wizard-summary-row">
              <span className="wizard-summary-label">Webhook</span>
              <span className="wizard-summary-val">
                {alertWebhookUrl.trim() ? "Terpasang" : "Opsional"}
              </span>
            </div>
          </div>
        </aside>

        {/* Right Clean White Form Area */}
        <div className="wizard-main">
          <div className="wizard-header">
            <div>
              <div className="eyebrow num">LANGKAH {step} DARI 4</div>
              <h3 className="card-title" style={{ fontSize: 21 }}>
                {currentMeta.title}
              </h3>
              <p className="card-caption">{currentMeta.subtitle}</p>
              <div className="wizard-progress-bar" aria-hidden="true">
                <div
                  className="wizard-progress-fill"
                  style={{ width: `${(step / 4) * 100}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              className="wizard-close-btn"
              aria-label="Tutup modal tambah target"
              onClick={resetAndClose}
            >
              ×
            </button>
          </div>

          <div className="wizard-body">
            {step === 1 && (
              <div className="form-grid">
                <div className="field field-full">
                  <label htmlFor="wiz-name" className="field-label">
                    Nama Layanan
                  </label>
                  <input
                    id="wiz-name"
                    type="text"
                    className="input"
                    placeholder="Contoh: GitDaily AI Production"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                  />
                </div>

                <div className="field field-full">
                  <label htmlFor="wiz-base-url" className="field-label">
                    Base URL
                  </label>
                  <input
                    id="wiz-base-url"
                    type="url"
                    className="input mono"
                    placeholder="https://api.domain-anda.com"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                  />
                  <span className="field-hint">
                    Wajib HTTPS di produksi. Localhost hanya aktif saat ALLOW_LOCAL_TARGETS=true di development.
                  </span>
                </div>

                <div className="field field-full">
                  <label htmlFor="wiz-health-path" className="field-label">
                    Health Check Path
                  </label>
                  <input
                    id="wiz-health-path"
                    type="text"
                    className="input mono"
                    placeholder="/api/health"
                    value={healthPath}
                    onChange={(e) => setHealthPath(e.target.value)}
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="section-stack" style={{ gap: 16 }}>
                <div className="notice-box">
                  <div className="field-label">Target yang akan diuji</div>
                  <div className="mono" style={{ marginTop: 4, fontSize: 13.5 }}>
                    {baseUrl.trim().replace(/\/+$/, "")}
                    {healthPath.startsWith("/") ? healthPath : `/${healthPath}`}
                  </div>
                  <p className="field-hint" style={{ margin: "6px 0 0" }}>
                    Pengujian memakai validator SSRF dan redirect manual agar tidak bisa membocorkan IP privat atau metadata cloud.
                  </p>
                </div>

                {adminAuthRequired && (
                  <div className="field">
                    <label htmlFor="wiz-admin-token-ping" className="field-label">
                      Admin Token (wajib untuk aksi admin di produksi)
                    </label>
                    <input
                      id="wiz-admin-token-ping"
                      type="password"
                      className="input mono"
                      autoComplete="off"
                      placeholder="Masukkan ADMIN_TOKEN..."
                      value={effectiveAdminToken}
                      onChange={(e) => updateAdminToken(e.target.value)}
                    />
                  </div>
                )}

                <div>
                  <button
                    type="button"
                    className="btn btn-accent"
                    disabled={pinging}
                    onClick={handleLivePing}
                  >
                    {pinging ? "Menguji Target..." : "Uji Health Check Langsung"}
                  </button>
                </div>

                {pingResult && (
                  <div
                    className={`notice-box ${pingResult.isUp ? "is-success" : "is-error"}`}
                    role="status"
                    aria-live="polite"
                  >
                    <strong>
                      {pingResult.isUp
                        ? `Health Check Berhasil (HTTP ${pingResult.httpStatus})`
                        : pingResult.blockedBySsrf
                          ? "Permintaan Diblokir Proteksi SSRF"
                          : "Health Check Gagal"}
                    </strong>
                    <div className="num" style={{ marginTop: 4 }}>
                      Respon: {formatMs(pingResult.responseMs)}
                      {pingResult.errorMessage ? ` · ${pingResult.errorMessage}` : ""}
                    </div>
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <form id="wizard-step3-form" className="form-grid" onSubmit={handleCreateService}>
                <div className="field">
                  <label htmlFor="wiz-interval" className="field-label">
                    Interval Cek (detik)
                  </label>
                  <input
                    id="wiz-interval"
                    type="number"
                    min={10}
                    max={3600}
                    className="input num"
                    value={checkIntervalSec}
                    onChange={(e) => setCheckIntervalSec(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="wiz-threshold" className="field-label">
                    Ambang Latensi p95 (ms)
                  </label>
                  <input
                    id="wiz-threshold"
                    type="number"
                    min={50}
                    max={60000}
                    className="input num"
                    value={latencyThresholdMs}
                    onChange={(e) => setLatencyThresholdMs(e.target.value)}
                  />
                </div>

                <div className="field field-full">
                  <label htmlFor="wiz-webhook" className="field-label">
                    Webhook Alert Discord / Telegram (Opsional)
                  </label>
                  <input
                    id="wiz-webhook"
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

                {adminAuthRequired && (
                  <div className="field field-full">
                    <label htmlFor="wiz-admin-token" className="field-label">
                      Admin Token (x-admin-token)
                    </label>
                    <input
                      id="wiz-admin-token"
                      type="password"
                      className="input mono"
                      autoComplete="off"
                      placeholder="Masukkan ADMIN_TOKEN untuk menyimpan target..."
                      value={effectiveAdminToken}
                      onChange={(e) => updateAdminToken(e.target.value)}
                    />
                  </div>
                )}
              </form>
            )}

            {step === 4 && createdKey && (
              <div
                role="region"
                aria-live="polite"
                aria-label="API Key baru satu kali tampil"
              >
                <div className="notice-box is-warning">
                  <strong>API Key untuk {createdKey.serviceName} siap dipakai</strong>
                  <p style={{ margin: "6px 0 0", fontSize: 13.5 }}>{createdKey.notice}</p>

                  <div className="api-key-box">
                    <code className="mono api-key-value">{createdKey.apiKey}</code>
                    <button
                      type="button"
                      className="btn btn-primary btn-compact"
                      onClick={handleCopyKey}
                    >
                      {copiedKey ? "API Key Tersalin" : "Salin API Key"}
                    </button>
                  </div>
                </div>

                <pre className="code-block mono" aria-label="Cuplikan integrasi SDK">
                  {buildSdkSnippet(createdKey.apiKey)}
                </pre>
              </div>
            )}

            {stepError && (
              <div className="notice-box is-error" role="alert" style={{ marginTop: 14 }}>
                {stepError}
              </div>
            )}
          </div>

          <div className="wizard-footer">
            {step === 1 && (
              <>
                <button type="button" className="btn" onClick={resetAndClose}>
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleNextFromStep1}
                >
                  Lanjut <span aria-hidden="true">→</span>
                </button>
              </>
            )}

            {step === 2 && (
              <>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setStepError(null);
                    setStep(1);
                  }}
                >
                  <span aria-hidden="true">←</span> Kembali
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setStepError(null);
                    setStep(3);
                  }}
                >
                  Lanjut <span aria-hidden="true">→</span>
                </button>
              </>
            )}

            {step === 3 && (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={submitting}
                  onClick={() => {
                    setStepError(null);
                    setStep(2);
                  }}
                >
                  <span aria-hidden="true">←</span> Kembali
                </button>
                <button
                  type="submit"
                  form="wizard-step3-form"
                  className="btn btn-primary"
                  disabled={submitting}
                >
                  {submitting ? "Menyimpan..." : "Simpan & Buat API Key →"}
                </button>
              </>
            )}

            {step === 4 && createdKey && (
              <>
                <button type="button" className="btn" onClick={resetAndClose}>
                  Selesai
                </button>
                <Link
                  href={`/services/${createdKey.serviceId}`}
                  className="btn btn-primary"
                  onClick={resetAndClose}
                >
                  Buka Detail Layanan <span aria-hidden="true">→</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
