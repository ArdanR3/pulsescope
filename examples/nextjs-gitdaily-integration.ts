/**
 * Contoh integrasi @pulsescope/sdk-node pada Next.js App Router (mis. proyek gitdaily-ai).
 * Non-blocking: kegagalan collector tidak pernah memperlambat atau menggagalkan response API utama.
 */
import { NextResponse } from "next/server";
import {
  createPulseScopeClient,
  withNextRouteMonitoring,
} from "@pulsescope/sdk-node";

// 1. Inisialisasi singleton client (taruh di src/lib/pulsescope.ts)
export const pulseScope = createPulseScopeClient({
  collectorUrl: process.env.PULSESCOPE_URL ?? "http://127.0.0.1:3000/api/ingest",
  apiKey: process.env.PULSESCOPE_API_KEY ?? "",
  flushIntervalMs: 5000,
  maxBatchSize: 25,
  requestTimeoutMs: 1500,
});

// 2. Bungkus Route Handler apa pun hanya dalam 1 baris
export const GET = withNextRouteMonitoring(
  pulseScope,
  "/api/repositories/:id/commits",
  async (_request: Request) => {
    const payload = { ok: true, checkedAt: new Date().toISOString() };
    return NextResponse.json(payload, { status: 200 });
  }
);
