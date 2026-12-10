import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import {
  findServiceByApiKeyPrefix,
  insertRequestMetricsBatch,
  processIngestRequest,
} from "@/lib/metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 128 * 1024; // 128 KB ceiling for up to 100 telemetry events

export async function POST(request: Request): Promise<NextResponse> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const length = Number(contentLengthHeader);
    if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Payload exceeds 128 KB limit." }, { status: 413 });
    }
  }

  let payload: unknown;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Payload exceeds 128 KB limit." }, { status: 413 });
    }
    payload = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "Malformed JSON request body." }, { status: 400 });
  }

  try {
    const db = getDbPool();
    const outcome = await processIngestRequest({
      apiKey: request.headers.get("x-api-key"),
      payload,
      findServiceByPrefix: (prefix) => findServiceByApiKeyPrefix(db, prefix),
      insertBatch: (serviceId, events) => insertRequestMetricsBatch(db, serviceId, events),
    });
    return NextResponse.json(outcome.body, { status: outcome.status });
  } catch (err) {
    console.error("[pulsescope] /api/ingest error:", err);
    return NextResponse.json({ error: "Failed to persist telemetry batch." }, { status: 500 });
  }
}
