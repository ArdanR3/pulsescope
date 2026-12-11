import { cookies } from "next/headers";
import Link from "next/link";
import { getDbPool } from "@/lib/db";
import { queryIncidentsList, type IncidentListItem } from "@/lib/dashboard";
import {
  DEMO_COOKIE_NAME,
  getDemoIncidentsList,
  shouldAutoUseDemoMode,
} from "@/lib/demoData";
import { IncidentsClient } from "@/components/IncidentsClient";
import { DatabaseErrorState, DemoModeBanner } from "@/components/States";

export const dynamic = "force-dynamic";

export default async function IncidentsPage() {
  let incidents: IncidentListItem[] = [];
  let dbError: string | null = null;
  let isDemoMode = false;

  if (shouldAutoUseDemoMode()) {
    isDemoMode = true;
    incidents = getDemoIncidentsList();
  } else {
    try {
      const db = getDbPool();
      incidents = await queryIncidentsList(db, { limit: 100 });
    } catch (error) {
      const cookieStore = await cookies();
      if (cookieStore.get(DEMO_COOKIE_NAME)?.value === "1") {
        isDemoMode = true;
        incidents = getDemoIncidentsList();
      } else {
        dbError =
          error instanceof Error
            ? error.message
            : "Gagal mengambil daftar insiden dari PostgreSQL.";
      }
    }
  }

  return (
    <div className="section-stack">
      {isDemoMode && <DemoModeBanner />}

      <div className="page-header">
        <div>
          <div className="eyebrow">STATE MACHINE ANTI-SPAM</div>
          <h1 className="page-title">
            Riwayat <span className="accent-word">Insiden & Downtime.</span>
          </h1>
          <p className="page-subtitle">
            Pantau status insiden OPEN dan RESOLVED hasil evaluasi worker health check dan p95.
          </p>
        </div>
        <Link href="/settings?wizard=1" className="btn btn-primary">
          Atur Webhook Alert <span aria-hidden="true">→</span>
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
