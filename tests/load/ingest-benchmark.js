import http from "k6/http";
import { check, sleep } from "k6";

/**
 * k6 Load Benchmark for PulseScope POST /api/ingest
 *
 * Usage:
 *   k6 run -e BASE_URL=http://127.0.0.1:3099 -e API_KEY=ps_live_... tests/load/ingest-benchmark.js
 */
export const options = {
  vus: Number(__ENV.VUS || 30),
  duration: __ENV.DURATION || "30s",
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<250", "p(99)<500"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3099";
const API_KEY = __ENV.API_KEY || "ps_live_demo_gitdaily_0000000000000000000000000001";
const BATCH_SIZE = Number(__ENV.BATCH_SIZE || 25);

const ROUTES = [
  { method: "GET", routePattern: "/api/orders/:id", baseMs: 38 },
  { method: "POST", routePattern: "/api/orders", baseMs: 92 },
  { method: "GET", routePattern: "/api/inventory/:id", baseMs: 24 },
  { method: "POST", routePattern: "/api/reports/export", baseMs: 280 },
  { method: "GET", routePattern: "/api/users/:id/profile", baseMs: 45 },
];

function buildBatchPayload() {
  const now = new Date().toISOString();
  const events = [];
  for (let i = 0; i < BATCH_SIZE; i += 1) {
    const pick = ROUTES[(i + __VU + __ITER) % ROUTES.length];
    const jitter = Math.random() * 45;
    const isError = Math.random() < 0.015;
    events.push({
      method: pick.method,
      routePattern: pick.routePattern,
      statusCode: isError ? 500 : 200,
      latencyMs: Math.round((pick.baseMs + jitter) * 100) / 100,
      recordedAt: now,
    });
  }
  return JSON.stringify({ events });
}

export default function () {
  const res = http.post(`${BASE_URL}/api/ingest`, buildBatchPayload(), {
    headers: {
      "Content-Type": "application/json",
      "x-api-key": API_KEY,
    },
    timeout: "5s",
  });

  check(res, {
    "status is 202": (r) => r.status === 202,
  });

  sleep(0.05);
}
