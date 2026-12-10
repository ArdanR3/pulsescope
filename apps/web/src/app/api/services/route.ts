import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import {
  createMonitoredService,
  queryServicesOverview,
} from "@/lib/dashboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    const db = getDbPool();
    const services = await queryServicesOverview(db);
    return NextResponse.json({ services });
  } catch (error) {
    console.error("[pulsescope] GET /api/services error:", error);
    return NextResponse.json(
      { error: "Tidak dapat memuat daftar layanan dari database PostgreSQL." },
      { status: 503 }
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Body request harus berupa JSON valid." },
      { status: 400 }
    );
  }

  try {
    const db = getDbPool();
    const outcome = await createMonitoredService(db, payload);
    if (!outcome.ok) {
      return NextResponse.json(
        { error: outcome.error },
        { status: outcome.status }
      );
    }

    return NextResponse.json(
      {
        service: outcome.service,
        apiKey: outcome.apiKey,
        notice:
          "Simpan API key ini sekarang. Server hanya menyimpan hash SHA-256 sehingga key tidak dapat ditampilkan ulang.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[pulsescope] POST /api/services error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan target layanan ke database." },
      { status: 500 }
    );
  }
}
