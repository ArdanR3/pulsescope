import { NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/adminAuth";
import { executeSsrfSafePing, testPingSchema } from "@/lib/dashboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

  const parsed = testPingSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "URL target tidak valid." },
      { status: 400 }
    );
  }

  const result = await executeSsrfSafePing(
    parsed.data.baseUrl,
    parsed.data.healthPath
  );

  return NextResponse.json(result, {
    status: result.blockedBySsrf ? 400 : 200,
  });
}
