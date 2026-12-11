import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDbPool } from "@/lib/db";
import {
  isValidUuid,
  queryServiceDetail,
  type ServiceDetailPayload,
} from "@/lib/dashboard";
import {
  DEMO_COOKIE_NAME,
  getDemoServiceDetail,
  shouldAutoUseDemoMode,
} from "@/lib/demoData";
import { formatMs, formatPct } from "@/lib/format";
import { ServiceDetailClient } from "@/components/ServiceDetailClient";
import { DatabaseErrorState, DemoModeBanner } from "@/components/States";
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
  let isDemoMode = false;

  if (shouldAutoUseDemoMode()) {
    isDemoMode = true;
    detail = getDemoServiceDetail(id, "1h");
  } else {
    try {
      const db = getDbPool();
      detail = await queryServiceDetail(db, id, "1h");
    } catch (error) {
      const cookieStore = await cookies();
      if (cookieStore.get(DEMO_COOKIE_NAME)?.value === "1") {
        isDemoMode = true;
        detail = getDemoServiceDetail(id, "1h");
      } else {
        dbError =
          error instanceof Error
            ? error.message
            : "Gagal mengambil detail layanan dari PostgreSQL.";
      }
    }
  }

  if (dbError) {
    return (
      <div className="section-stack">
        <div className="page-header">
          <div>
            <Link href="/dashboard" className="card-caption">
              ← Kembali ke Dashboard
            </Link>
            <h1 className="page-title" style={{ marginTop: 6 }}>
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
      {isDemoMode && <DemoModeBanner />}

      <section className="card">
        <div className="card-body">
          <div className="page-header" style={{ marginBottom: 0 }}>
            <div>
              <Link href="/dashboard" className="eyebrow" style={{ marginBottom: 4 }}>
                ← KEMBALI KE DASHBOARD
              </Link>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  marginTop: 4,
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
            <div className="meta-item-value" style={{ color: "var(--accent-text)" }}>
              {formatMs(service.p95Ms1h)}
            </div>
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
