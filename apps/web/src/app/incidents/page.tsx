import Link from "next/link";
import { getDbPool } from "@/lib/db";
import { queryIncidentsList, type IncidentListItem } from "@/lib/dashboard";
import { IncidentsClient } from "@/components/IncidentsClient";
import { DatabaseErrorState } from "@/components/States";

export const dynamic = "force-dynamic";

export default async function IncidentsPage() {
  let incidents: IncidentListItem[] = [];
  let dbError: string | null = null;

  try {
    const db = getDbPool();
    incidents = await queryIncidentsList(db, { limit: 100 });
  } catch (error) {
    dbError =
      error instanceof Error
        ? error.message
        : "Gagal mengambil daftar insiden dari PostgreSQL.";
  }

  return (
    <div className="section-stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Riwayat Insiden & Downtime</h1>
          <p className="page-subtitle">
            Pantau status insiden OPEN dan RESOLVED hasil evaluasi worker health check dan p95.
          </p>
        </div>
        <Link href="/settings" className="btn">
          Atur Webhook Alert
        </Link>
      </div>

      {dbError ? (
        <DatabaseErrorState detail={dbError} />
      ) : (
        <IncidentsClient incidents={incidents} />
      )}
    </div>
  );
}
