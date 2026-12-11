import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { shouldAutoUseDemoMode } from "@/lib/demoData";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  if (shouldAutoUseDemoMode()) {
    return NextResponse.json({
      status: "ok",
      db: "demo-mode",
      latencyMs: 0,
    });
  }

  const start = performance.now();
  try {
    const db = getDbPool();
    await db.query("SELECT 1");
    return NextResponse.json({
      status: "ok",
      db: "connected",
      latencyMs: Number((performance.now() - start).toFixed(2)),
    });
  } catch {
    return NextResponse.json(
      {
        status: "degraded",
        db: "unreachable",
      },
      { status: 503 }
    );
  }
}
