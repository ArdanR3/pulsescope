import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import {
  isValidUuid,
  parseMetricsRange,
  queryServiceDetail,
} from "@/lib/dashboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Format ID layanan tidak valid." },
      { status: 400 }
    );
  }

  const url = new URL(request.url);
  const range = parseMetricsRange(url.searchParams.get("range"));

  try {
    const db = getDbPool();
    const detail = await queryServiceDetail(db, id, range);
    if (!detail) {
      return NextResponse.json(
        { error: "Layanan tidak ditemukan." },
        { status: 404 }
      );
    }
    return NextResponse.json(detail);
  } catch (error) {
    console.error("[pulsescope] GET /api/services/[id]/metrics error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil metrik latensi dari database." },
      { status: 503 }
    );
  }
}
