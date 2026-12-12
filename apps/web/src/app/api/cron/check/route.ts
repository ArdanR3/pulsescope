import { NextResponse } from "next/server";
import { PgWorkerRepository, PulseScopeWorker } from "@pulsescope/worker";
import { verifyCronSecret } from "@/lib/adminAuth";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleCronCheck(request: Request): Promise<NextResponse> {
  const auth = verifyCronSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const db = getDbPool();
    const repository = new PgWorkerRepository(db);
    const worker = new PulseScopeWorker({ repository });
    const now = new Date();
    const summary = await worker.runCronTick(now);

    return NextResponse.json(
      {
        ok: true,
        checkedAt: now.toISOString(),
        checkedCount: summary.checkedCount,
        services: summary.services,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[pulsescope] /api/cron/check error:", error);
    return NextResponse.json(
      { error: "Gagal menjalankan siklus health check terjadwal." },
      { status: 500 }
    );
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  return handleCronCheck(request);
}

export async function POST(request: Request): Promise<NextResponse> {
  return handleCronCheck(request);
}
