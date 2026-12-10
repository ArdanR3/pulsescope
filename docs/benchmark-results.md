# PulseScope Ingestion Benchmark Results

Measured locally against a production Next.js 15 (`next start`) instance backed by PostgreSQL 18 using single vectorized `UNNEST` bulk inserts, Zod batch validation, and constant-time SHA-256 `x-api-key` authentication.

## Test Configuration

| Parameter | Value |
| :--- | :--- |
| Endpoint | `POST /api/ingest` |
| Server Mode | `@pulsescope/web` production build (`next start`) |
| Database | PostgreSQL 18 (local TCP loopback `127.0.0.1:5433`) |
| Concurrency | 30 virtual users (VUs) |
| Batch Size | 25 telemetry events per HTTP request |
| Duration | 30.01 seconds |
| Load Script | `tests/load/run-local-benchmark.mjs` (Node.js equivalent of `tests/load/ingest-benchmark.js` for k6) |

## Measured Results

| Metric | Measured Value |
| :--- | :--- |
| Total HTTP Requests | 21,937 |
| Succeeded (`HTTP 202`) | 21,937 |
| Failed Requests | 0 (`0.00%` error rate) |
| Request Throughput | **730.96 req/s** |
| Event Ingestion Throughput | **18,273.92 events/s** |
| Total Events Persisted (30s) | **548,425 events** |
| Latency Average | 41.00 ms |
| Latency `p50` | **38.62 ms** |
| Latency `p95` | **58.27 ms** |
| Latency `p99` | **83.79 ms** |
| Latency Max | 253.82 ms |

## Reproducing Locally

Using `k6` (if installed in `PATH`):

```bash
k6 run -e BASE_URL=http://127.0.0.1:3099 -e API_KEY=ps_live_... tests/load/ingest-benchmark.js
```

Using the zero-dependency Node.js runner included in this repository:

```bash
node tests/load/run-local-benchmark.mjs \
  --url http://127.0.0.1:3099 \
  --api-key ps_live_... \
  --vus 30 \
  --duration 30 \
  --batch-size 25
```
