/**
 * Portable Node.js equivalent of tests/load/ingest-benchmark.js for machines without k6 in PATH.
 * Spawns concurrent virtual users sending batched telemetry to POST /api/ingest for a fixed duration
 * and prints exact req/s, events/s, p50, p95, p99, and error rate as JSON + readable summary.
 *
 * Usage:
 *   node tests/load/run-local-benchmark.mjs --url http://127.0.0.1:3099 --api-key ps_live_... --vus 30 --duration 30 --batch-size 25
 */
import { performance } from "node:perf_hooks";

function parseArg(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx !== -1 && process.argv[idx + 1] !== undefined) {
    return process.argv[idx + 1];
  }
  return fallback;
}

const baseUrl = parseArg("--url", process.env.BASE_URL || "http://127.0.0.1:3099").replace(/\/+$/, "");
const apiKey = parseArg(
  "--api-key",
  process.env.API_KEY || "ps_live_demo_gitdaily_0000000000000000000000000001"
);
const vus = Number(parseArg("--vus", "30"));
const durationSec = Number(parseArg("--duration", "30"));
const batchSize = Number(parseArg("--batch-size", "25"));

const ROUTES = [
  { method: "GET", routePattern: "/api/orders/:id", baseMs: 38 },
  { method: "POST", routePattern: "/api/orders", baseMs: 92 },
  { method: "GET", routePattern: "/api/inventory/:id", baseMs: 24 },
  { method: "POST", routePattern: "/api/reports/export", baseMs: 280 },
  { method: "GET", routePattern: "/api/users/:id/profile", baseMs: 45 },
];

function buildPayload(vuId, iter) {
  const now = new Date().toISOString();
  const events = new Array(batchSize);
  for (let i = 0; i < batchSize; i += 1) {
    const pick = ROUTES[(i + vuId + iter) % ROUTES.length];
    const jitter = Math.random() * 45;
    events[i] = {
      method: pick.method,
      routePattern: pick.routePattern,
      statusCode: Math.random() < 0.015 ? 500 : 200,
      latencyMs: Math.round((pick.baseMs + jitter) * 100) / 100,
      recordedAt: now,
    };
  }
  return JSON.stringify({ events });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

const latencies = [];
let totalRequests = 0;
let succeededRequests = 0;
let failedRequests = 0;
let totalEventsAccepted = 0;

const startWall = performance.now();
const deadline = startWall + durationSec * 1000;

async function runVirtualUser(vuId) {
  let iter = 0;
  while (performance.now() < deadline) {
    const reqStart = performance.now();
    try {
      const res = await fetch(`${baseUrl}/api/ingest`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
        },
        body: buildPayload(vuId, iter),
        signal: AbortSignal.timeout(5000),
      });
      await res.body?.cancel?.().catch(() => {});
      const elapsed = performance.now() - reqStart;
      totalRequests += 1;
      latencies.push(elapsed);
      if (res.status === 202) {
        succeededRequests += 1;
        totalEventsAccepted += batchSize;
      } else {
        failedRequests += 1;
      }
    } catch {
      const elapsed = performance.now() - reqStart;
      totalRequests += 1;
      failedRequests += 1;
      latencies.push(elapsed);
    }
    iter += 1;
  }
}

await Promise.all(Array.from({ length: vus }, (_, idx) => runVirtualUser(idx + 1)));

const elapsedSec = (performance.now() - startWall) / 1000;
latencies.sort((a, b) => a - b);

const avgMs =
  latencies.length > 0
    ? Math.round((latencies.reduce((acc, v) => acc + v, 0) / latencies.length) * 100) / 100
    : 0;

const summary = {
  target: `${baseUrl}/api/ingest`,
  vus,
  durationSec: Math.round(elapsedSec * 100) / 100,
  batchSize,
  totalRequests,
  succeededRequests,
  failedRequests,
  errorRatePct:
    totalRequests > 0 ? Math.round((failedRequests / totalRequests) * 10000) / 100 : 0,
  requestsPerSec: Math.round((totalRequests / elapsedSec) * 100) / 100,
  eventsPerSec: Math.round((totalEventsAccepted / elapsedSec) * 100) / 100,
  totalEventsAccepted,
  latencyMs: {
    avg: avgMs,
    p50: percentile(latencies, 0.5),
    p95: percentile(latencies, 0.95),
    p99: percentile(latencies, 0.99),
    max: latencies.length > 0 ? Math.round(latencies[latencies.length - 1] * 100) / 100 : 0,
  },
};

console.log(JSON.stringify(summary, null, 2));
process.exit(0);
