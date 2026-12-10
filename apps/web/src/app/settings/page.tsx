import { getDbPool } from "@/lib/db";
import {
  queryServicesOverview,
  type ServiceOverviewItem,
} from "@/lib/dashboard";
import { SettingsClient } from "@/components/SettingsClient";
import { DatabaseErrorState } from "@/components/States";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  let services: ServiceOverviewItem[] = [];
  let dbError: string | null = null;

  try {
    const db = getDbPool();
    services = await queryServicesOverview(db);
  } catch (error) {
    dbError =
      error instanceof Error
        ? error.message
        : "Gagal memuat daftar target layanan dari PostgreSQL.";
  }

  return (
    <div className="section-stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Pengaturan Target API</h1>
          <p className="page-subtitle">
            Daftarkan layanan baru, jalankan uji health check langsung dengan proteksi SSRF, dan kelola API key.
          </p>
        </div>
      </div>

      {dbError ? (
        <DatabaseErrorState detail={dbError} />
      ) : (
        <SettingsClient initialServices={services} />
      )}
    </div>
  );
}
