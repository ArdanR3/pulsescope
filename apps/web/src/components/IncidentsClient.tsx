"use client";

import Link from "next/link";
import { useState } from "react";
import type { IncidentListItem } from "@/lib/dashboard";
import { formatTimestampShort } from "@/lib/format";
import { IncidentStatusBadge } from "./StatusBadge";

type FilterOption = "ALL" | "OPEN" | "RESOLVED";

export function IncidentsClient({
  incidents,
}: {
  incidents: IncidentListItem[];
}) {
  const [filter, setFilter] = useState<FilterOption>("ALL");

  const openCount = incidents.filter((i) => i.status === "OPEN").length;
  const resolvedCount = incidents.filter((i) => i.status === "RESOLVED").length;

  const filtered =
    filter === "ALL"
      ? incidents
      : incidents.filter((item) => item.status === filter);

  return (
    <section className="card" aria-label="Daftar riwayat insiden">
      <div className="card-header">
        <div>
          <h2 className="card-title">Log Insiden Layanan</h2>
          <p className="card-caption">
            Insiden aktif ditampilkan paling atas lengkap dengan total durasi gangguan.
          </p>
        </div>

        <div className="segmented" role="group" aria-label="Filter status insiden">
          <button
            type="button"
            className="segmented-btn num"
            aria-pressed={filter === "ALL"}
            onClick={() => setFilter("ALL")}
          >
            Semua ({incidents.length})
          </button>
          <button
            type="button"
            className="segmented-btn num"
            aria-pressed={filter === "OPEN"}
            onClick={() => setFilter("OPEN")}
          >
            OPEN ({openCount})
          </button>
          <button
            type="button"
            className="segmented-btn num"
            aria-pressed={filter === "RESOLVED"}
            onClick={() => setFilter("RESOLVED")}
          >
            RESOLVED ({resolvedCount})
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card-body">
          <p className="card-caption" style={{ margin: 0 }}>
            {filter === "OPEN"
              ? "Tidak ada insiden aktif saat ini. Semua layanan dalam kondisi stabil."
              : "Belum ada riwayat insiden tercatat di database."}
          </p>
        </div>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Layanan & Ringkasan</th>
              <th>Status</th>
              <th>Aturan</th>
              <th className="align-right">Durasi</th>
              <th className="align-right">Dibuka</th>
              <th className="align-right">Pulih</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr key={item.id}>
                <td data-primary="true">
                  <Link href={`/services/${item.serviceId}`} className="cell-primary">
                    {item.serviceName}
                  </Link>
                  <span className="cell-secondary">{item.summary}</span>
                </td>
                <td data-label="Status">
                  <IncidentStatusBadge status={item.status} />
                </td>
                <td data-label="Aturan">
                  <span className="method-pill mono">{item.ruleType}</span>
                </td>
                <td data-label="Durasi" className="align-right num" style={{ fontWeight: 600 }}>
                  {item.downtimeFormatted}
                </td>
                <td data-label="Dibuka" className="align-right num">
                  {formatTimestampShort(item.openedAt)}
                </td>
                <td data-label="Pulih" className="align-right num">
                  {item.resolvedAt ? formatTimestampShort(item.resolvedAt) : "Berlangsung"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
