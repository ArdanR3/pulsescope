import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminToken } from "@/lib/adminAuth";
import { getDbPool } from "@/lib/db";
import { shouldAutoUseDemoMode } from "@/lib/demoData";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const serviceIdSchema = z.string().uuid("ID layanan harus berupa UUID valid.");

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = verifyAdminToken(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  const parsed = serviceIdSchema.safeParse(id);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "ID layanan tidak valid." },
      { status: 400 }
    );
  }

  if (shouldAutoUseDemoMode()) {
    return NextResponse.json({ deleted: true, id: parsed.data, demoMode: true }, { status: 200 });
  }

  try {
    const db = getDbPool();
    const res = await db.query<{ id: string; name: string }>(
      `DELETE FROM services
       WHERE id = $1::uuid
       RETURNING id, name`,
      [parsed.data]
    );
    if (res.rowCount === 0) {
      return NextResponse.json(
        { error: "Target layanan tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { deleted: true, id: res.rows[0]!.id, name: res.rows[0]!.name },
      { status: 200 }
    );
  } catch (error) {
    console.error("[pulsescope] DELETE /api/services/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus target layanan dari database PostgreSQL." },
      { status: 500 }
    );
  }
}
