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
}: {
  initialServices: ServiceOverviewItem[];
  initialWizardOpen?: boolean;
}) {
  const [services, setServices] = useState<ServiceOverviewItem[]>(initialServices);
  const [wizardOpen, setWizardOpen] = useState(initialWizardOpen);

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

      <AddTargetWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onServiceCreated={(added) => {
          setServices((prev) => [added, ...prev]);
        }}
      />
    </div>
  );
}
