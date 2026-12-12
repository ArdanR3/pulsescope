"use client";

import Link from "next/link";
import { useState } from "react";
import type { ServiceOverviewItem } from "@/lib/dashboard";
import { AddTargetWizardModal } from "./AddTargetWizardModal";
import { SdkQuickstartEmptyState } from "./States";
import { ServiceStatusBadge } from "./StatusBadge";

export function SettingsClient({
  initialServices,
  initialWizardOpen = false,
  adminAuthRequired = false,
}: {
  initialServices: ServiceOverviewItem[];
  initialWizardOpen?: boolean;
  adminAuthRequired?: boolean;
}) {
  const [services, setServices] = useState<ServiceOverviewItem[]>(initialServices);
  const [wizardOpen, setWizardOpen] = useState(initialWizardOpen);
  const [adminToken, setAdminToken] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);

  const handleDeleteService = async (svc: ServiceOverviewItem) => {
    setActionFeedback(null);
    if (adminAuthRequired && !adminToken.trim()) {
      setActionFeedback({
        type: "error",
        message: "Masukkan Admin Token terlebih dahulu sebelum menghapus target.",
      });
      return;
    }

    setDeletingId(svc.id);
    try {
      const headers: Record<string, string> = {};
      if (adminToken.trim()) {
        headers["x-admin-token"] = adminToken.trim();
      }
      const res = await fetch(`/api/services/${svc.id}`, {
        method: "DELETE",
        headers,
      });
      const data = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok) {
        setActionFeedback({
          type: "error",
          message: data.error ?? `Gagal menghapus ${svc.name}.`,
        });
        return;
      }
      setServices((prev) => prev.filter((item) => item.id !== svc.id));
      setActionFeedback({
        type: "success",
        message: `Target ${svc.name} berhasil dihapus.`,
      });
    } catch {
      setActionFeedback({
        type: "error",
        message: "Gagal menghubungi server PulseScope saat menghapus target.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="section-stack">
      <section className="card" aria-label="Pendaftaran target baru">
        <div className="card-body">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div className="eyebrow">WIZARD 4 LANGKAH · PROTEKSI SSRF</div>
              <h2 className="card-title" style={{ fontSize: 20 }}>
                Daftarkan Target API dan Dapatkan API Key Baru
              </h2>
              <p className="card-caption" style={{ maxWidth: 620 }}>
                Uji konektivitas health check secara langsung dengan validasi DNS dan redirect
                manual, atur ambang p95 serta webhook Discord atau Telegram, lalu salin API key
                satu kali tampil.
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setWizardOpen(true)}
            >
              + Tambah Target API <span aria-hidden="true">→</span>
            </button>
          </div>

          {adminAuthRequired && (
            <div className="field" style={{ marginTop: 18, maxWidth: 420 }}>
              <label htmlFor="settings-admin-token" className="field-label">
                Admin Token (diperlukan untuk tambah atau hapus target)
              </label>
              <input
                id="settings-admin-token"
                type="password"
                className="input mono"
                autoComplete="off"
                placeholder="Masukkan ADMIN_TOKEN..."
                value={adminToken}
                onChange={(e) => setAdminToken(e.target.value)}
              />
            </div>
          )}

          {actionFeedback && (
            <div
              className={`notice-box ${actionFeedback.type === "error" ? "is-error" : "is-success"}`}
              role="status"
              style={{ marginTop: 14 }}
            >
              {actionFeedback.message}
            </div>
          )}
        </div>
      </section>

      <section className="card" aria-label="Daftar target layanan terdaftar">
        <div className="card-header">
          <div>
            <h2 className="card-title">Layanan Terdaftar</h2>
            <p className="card-caption">
              Hanya prefix API key yang ditampilkan karena nilai mentah di-hash dengan SHA-256.
            </p>
          </div>
          <span className="summary-chip num">{services.length} layanan</span>
        </div>

        {services.length === 0 ? (
          <SdkQuickstartEmptyState
            title="Belum ada target API terdaftar"
            description="Klik Tambah Target API di atas untuk membuka wizard konfigurasi, lalu salin cuplikan SDK ke backend Anda."
            showSettingsCta={false}
          />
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
                  <td data-label="Aksi" className="align-right">
                    <button
                      type="button"
                      className="btn btn-compact"
                      disabled={deletingId === svc.id}
                      onClick={() => handleDeleteService(svc)}
                      style={{ color: "#B91C1C" }}
                    >
                      {deletingId === svc.id ? "Menghapus..." : "Hapus"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <AddTargetWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        adminAuthRequired={adminAuthRequired}
        adminToken={adminToken}
        onAdminTokenChange={setAdminToken}
        onServiceCreated={(added) => {
          setServices((prev) => [added, ...prev]);
        }}
      />
    </div>
  );
}
