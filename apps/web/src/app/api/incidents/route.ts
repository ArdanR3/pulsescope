import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { isValidUuid, queryIncidentsList } from "@/lib/dashboard";
import {
  getDemoIncidentsList,
  hasDemoCookie,
  shouldAutoUseDemoMode,
} from "@/lib/demoData";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const statusParam = url.searchParams.get("status");
  const serviceIdParam = url.searchParams.get("serviceId");

  const statusFilter =
    statusParam === "OPEN" || statusParam === "RESOLVED"
      ? statusParam
      : undefined;

  if (serviceIdParam && !isValidUuid(serviceIdParam)) {
    return NextResponse.json(
      { error: "Parameter serviceId harus berupa UUID valid." },
      { status: 400 }
    );
  }

  if (shouldAutoUseDemoMode()) {
    return NextResponse.json({
      incidents: getDemoIncidentsList({
        status: statusFilter,
        serviceId: serviceIdParam ?? undefined,
      }),
      demoMode: true,
    });
  }

  try {
    const db = getDbPool();
    const incidents = await queryIncidentsList(db, {
      status: statusFilter,
      serviceId: serviceIdParam ?? undefined,
    });
    return NextResponse.json({ incidents });
  } catch (error) {
    if (hasDemoCookie(request.headers.get("cookie"))) {
      return NextResponse.json({
        incidents: getDemoIncidentsList({
          status: statusFilter,
          serviceId: serviceIdParam ?? undefined,
        }),
        demoMode: true,
      });
    }
    console.error("[pulsescope] GET /api/incidents error:", error);
    return NextResponse.json(
      { error: "Gagal memuat riwayat insiden dari database." },
      { status: 503 }
    );
  }
}
