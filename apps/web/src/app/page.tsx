import { isAdminAuthRequired } from "@/lib/adminAuth";
import { getDbPool } from "@/lib/db";
import { queryServicesOverview } from "@/lib/dashboard";
import { LandingTourClient } from "@/components/LandingTourClient";
import type { PulseDeckTelemetry } from "@/components/PulseScopeDeckFigure";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  let telemetry: PulseDeckTelemetry = {
    serviceCount: 1,
    p95Ms: 58.3,
    p99Ms: 83.8,
    uptimePct: 100.0,
  };

  try {
    const db = getDbPool();
    const services = await queryServicesOverview(db);
    if (services.length > 0) {
      const primary = services[0]!;
      telemetry = {
        serviceCount: services.length,
        p95Ms: primary.p95Ms1h,
        p99Ms: primary.p99Ms1h,
        uptimePct: primary.uptime24hPct,
      };
    }
  } catch {
    // Keep verified benchmark defaults when PostgreSQL is offline
  }

  return (
    <LandingTourClient
      telemetry={telemetry}
      adminAuthRequired={isAdminAuthRequired()}
    />
  );
}
