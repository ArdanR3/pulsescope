import { cookies } from "next/headers";
import { isAdminAuthRequired } from "@/lib/adminAuth";
import { getDbPool } from "@/lib/db";
import {
  queryServicesOverview,
  type ServiceOverviewItem,
} from "@/lib/dashboard";
import {
  DEMO_COOKIE_NAME,
  getDemoServicesOverview,
  shouldAutoUseDemoMode,
} from "@/lib/demoData";
import { SettingsClient } from "@/components/SettingsClient";
import { DatabaseErrorState, DemoModeBanner } from "@/components/States";

export const dynamic = "force-dynamic";

interface SettingsPageProps {
  searchParams: Promise<{ wizard?: string }>;
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const params = await searchParams;
  const openWizardOnLoad = params.wizard === "1";

  let services: ServiceOverviewItem[] = [];
  let dbError: string | null = null;
  let isDemoMode = false;

  if (shouldAutoUseDemoMode()) {
    isDemoMode = true;
    services = getDemoServicesOverview();
  } else {
    try {
      const db = getDbPool();
      services = await queryServicesOverview(db);
    } catch (error) {
      const cookieStore = await cookies();
      if (cookieStore.get(DEMO_COOKIE_NAME)?.value === "1") {
        isDemoMode = true;
        services = getDemoServicesOverview();
      } else {
        dbError =
          error instanceof Error
            ? error.message
            : "Gagal memuat daftar target layanan dari PostgreSQL.";
      }
    }
  }

  return (
    <div className="section-stack">
      {isDemoMode && <DemoModeBanner />}

      <div className="page-header">
        <div>
          <div className="eyebrow">KONFIGURASI TARGET</div>
          <h1 className="page-title">
            Pengaturan <span className="accent-word">Target API.</span>
          </h1>
          <p className="page-subtitle">
            Kelola layanan yang dipantau, uji health check SSRF-safe, dan terbitkan API key.
          </p>
        </div>
      </div>

      {dbError ? (
        <DatabaseErrorState detail={dbError} />
      ) : (
        <SettingsClient
          initialServices={services}
          initialWizardOpen={openWizardOnLoad}
          adminAuthRequired={isAdminAuthRequired()}
        />
      )}
    </div>
  );
}
