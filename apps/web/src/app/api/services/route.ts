import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/adminAuth";
import { getDbPool } from "@/lib/db";
import {
  createMonitoredService,
  createServiceSchema,
  generateServiceApiKey,
  queryServicesOverview,
} from "@/lib/dashboard";
import {
  getDemoServicesOverview,
  hasDemoCookie,
  shouldAutoUseDemoMode,
} from "@/lib/demoData";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  if (shouldAutoUseDemoMode()) {
    return NextResponse.json({
      services: getDemoServicesOverview(),
      demoMode: true,
    });
  }
  try {
    const db = getDbPool();
    const services = await queryServicesOverview(db);
    return NextResponse.json({ services });
  } catch (error) {
    if (hasDemoCookie(request.headers.get("cookie"))) {
      return NextResponse.json({
        services: getDemoServicesOverview(),
        demoMode: true,
      });
    }
    console.error("[pulsescope] GET /api/services error:", error);
    return NextResponse.json(
      { error: "Tidak dapat memuat daftar layanan dari database PostgreSQL." },
      { status: 503 }
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = verifyAdminToken(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Body request harus berupa JSON valid." },
      { status: 400 }
    );
  }

  if (shouldAutoUseDemoMode()) {
    const parsed = createServiceSchema.safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data target layanan tidak valid." },
        { status: 400 }
      );
    }
    const { rawKey, prefix } = generateServiceApiKey();
    return NextResponse.json(
      {
        service: {
          id: crypto.randomUUID(),
          name: parsed.data.name,
          baseUrl: parsed.data.baseUrl.replace(/\/+$/, ""),
          healthPath: parsed.data.healthPath,
          apiKeyPrefix: prefix,
          checkIntervalSec: parsed.data.checkIntervalSec,
          latencyThresholdMs: parsed.data.latencyThresholdMs,
          hasWebhook: Boolean(parsed.data.alertWebhookUrl),
          createdAt: new Date().toISOString(),
        },
        apiKey: rawKey,
        demoMode: true,
        notice:
          "Mode Demo aktif: API key simulasi ini hanya untuk pratinjau UI dan tidak tersimpan ke PostgreSQL.",
      },
      { status: 201 }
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
    if (hasDemoCookie(request.headers.get("cookie"))) {
      const parsed = createServiceSchema.safeParse(payload);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Data target layanan tidak valid." },
          { status: 400 }
        );
      }
      const { rawKey, prefix } = generateServiceApiKey();
      return NextResponse.json(
        {
          service: {
            id: crypto.randomUUID(),
            name: parsed.data.name,
            baseUrl: parsed.data.baseUrl.replace(/\/+$/, ""),
            healthPath: parsed.data.healthPath,
            apiKeyPrefix: prefix,
            checkIntervalSec: parsed.data.checkIntervalSec,
            latencyThresholdMs: parsed.data.latencyThresholdMs,
            hasWebhook: Boolean(parsed.data.alertWebhookUrl),
            createdAt: new Date().toISOString(),
          },
          apiKey: rawKey,
          demoMode: true,
          notice:
            "Mode Demo aktif: API key simulasi ini hanya untuk pratinjau UI dan tidak tersimpan ke PostgreSQL.",
        },
        { status: 201 }
      );
    }
    console.error("[pulsescope] POST /api/services error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan target layanan ke database." },
      { status: 500 }
    );
  }
}
