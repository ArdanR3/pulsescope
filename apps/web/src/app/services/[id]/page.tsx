import Link from "next/link";
import { notFound } from "next/navigation";
import { getDbPool } from "@/lib/db";
import {
  isValidUuid,
  queryServiceDetail,
  type ServiceDetailPayload,
} from "@/lib/dashboard";
import { formatMs, formatPct } from "@/lib/format";
import { ServiceDetailClient } from "@/components/ServiceDetailClient";
import { DatabaseErrorState } from "@/components/States";
import { ServiceStatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

interface ServiceDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ServiceDetailPage({ params }: ServiceDetailPageProps) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  let detail: ServiceDetailPayload | null = null;
  let dbError: string | null = null;

  try {
    const db = getDbPool();
    detail = await queryServiceDetail(db, id, "1h");
  } catch (error) {
    dbError =
      error instanceof Error
        ? error.message
        : "Gagal mengambil detail layanan dari PostgreSQL.";
  }

  if (dbError) {
    return (
      <div className="section-stack">
        <div className="page-header">
          <div>
            <Link href="/" className="card-caption">
              ← Kembali ke Overview
            </Link>
            <h1 className="page-title" style={{ marginTop: 4 }}>
              Detail Layanan
            </h1>
          </div>
        </div>
        <DatabaseErrorState detail={dbError} />
      </div>
    );
  }

  if (!detail) {
    notFound();
  }

  const { service } = detail;

  return (
    <div className="section-stack">
      <section className="card">
        <div className="card-body">
          <div className="page-header" style={{ marginBottom: 0 }}>
            <div>
              <Link href="/" className="card-caption">
                ← Kembali ke Overview
              </Link>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                  marginTop: 6,
                }}
              >
                <h1 className="page-title">{service.name}</h1>
                <ServiceStatusBadge status={service.status} />
              </div>
              <p className="page-subtitle mono">
                {service.baseUrl}
                {service.healthPath}
              </p>
            </div>

            <Link href="/settings" className="btn">
              Kelola Target
            </Link>
          </div>
        </div>

        <div className="meta-strip num">
          <div>
            <div className="meta-item-label">Uptime 24 Jam</div>
            <div className="meta-item-value">{formatPct(service.uptime24hPct)}</div>
          </div>
          <div>
            <div className="meta-item-label">p95 (1 Jam)</div>
            <div className="meta-item-value">{formatMs(service.p95Ms1h)}</div>
          </div>
          <div>
            <div className="meta-item-label">p99 (1 Jam)</div>
            <div className="meta-item-value">{formatMs(service.p99Ms1h)}</div>
          </div>
          <div>
            <div className="meta-item-label">Error 5xx (1 Jam)</div>
            <div className="meta-item-value">{formatPct(service.errorRate5xx1h)}</div>
          </div>
          <div>
            <div className="meta-item-label">Ambang p95</div>
            <div className="meta-item-value">{service.latencyThresholdMs} ms</div>
          </div>
          <div>
            <div className="meta-item-label">Interval Cek</div>
            <div className="meta-item-value">{service.checkIntervalSec}s</div>
          </div>
        </div>
      </section>

      <ServiceDetailClient initialDetail={detail} />
    </div>
  );
}
