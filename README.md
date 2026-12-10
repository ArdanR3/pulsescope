# PulseScope

Lightweight API observability, latency percentile (`p50`/`p95`/`p99`) monitoring, scheduled health checks, and anti-spam incident alerting built with TypeScript, Next.js 15, and PostgreSQL / TimescaleDB.

Designed to monitor production backends (such as Express, Next.js Route Handlers, and ASP.NET Core services) without blocking application traffic or adding heavy observability vendor lock-in.

## Architecture

```text
+-------------------------------+          +-----------------------------------+
| Monitored Backend Services    |          | PostgreSQL 16+ / TimescaleDB      |
| (Express / Next.js / ASP.NET) |          |  - services (SHA-256 key hash)    |
|  @pulsescope/sdk-node         |          |  - request_metrics (UNNEST bulk)  |
|  - normalize numeric/UUID->:id|          |  - health_checks                  |
|  - non-blocking 5s/25 buffer  |          |  - alert_incidents (cooldown)     |
+---------------+---------------+          +-----------------+-----------------+
                | POST /api/ingest (x-api-key)               ^
                v                                            |
+---------------+---------------+          +-----------------+-----------------+
| apps/web (Next.js 15 + API)   |          | apps/worker (Background Runner)   |
|  - Constant-time SHA-256 auth |          |  - Scheduled GET health checks    |
|  - PostgreSQL percentile_cont |          |  - SSRF + manual redirect guard   |
|  - Triage UI + custom SVG     |          |  - SERVICE_DOWN (2x) / p95 (3x)   |
|  - Live SSRF-safe ping tester |          |  - 15m cooldown + Discord/Telegram|
+-------------------------------+          +-----------------------------------+
```

```mermaid
flowchart LR
  SDK["@pulsescope/sdk-node\n(5s / 25-event buffer)"] -->|"POST /api/ingest\n(x-api-key SHA-256)"| Web["apps/web\nNext.js 15 + Collector API"]
  Web -->|"Single UNNEST bulk insert\n& percentile_cont(0.50/0.95/0.99)"| DB[("PostgreSQL / TimescaleDB")]
  Worker["apps/worker\nHealth & Alert Evaluator"] -->|"SSRF-validated GET\n(redirect: manual)"| Targets["Monitored APIs"]
  Worker -->|"State machine\n15m anti-spam cooldown"| DB
  Worker -->|"Allowlisted webhooks"| Alerts["Discord / Telegram"]
```

## 5-Line SDK Quickstart

Install or link `@pulsescope/sdk-node` and attach the non-blocking middleware. If the collector is down or slow, batches time out at `1500 ms` and drop safely without impacting user requests.

```ts
import { createPulseScopeClient, createExpressMiddleware } from "@pulsescope/sdk-node";
const pulse = createPulseScopeClient({
  collectorUrl: "http://localhost:3000/api/ingest",
  apiKey: process.env.PULSESCOPE_API_KEY!,
});
app.use(createExpressMiddleware(pulse));
```

Additional copy-paste integration examples are available in:
- [`examples/nextjs-gitdaily-integration.ts`](examples/nextjs-gitdaily-integration.ts) — Next.js App Router Route Handler wrapper
- [`examples/aspnet-middleware-example.cs`](examples/aspnet-middleware-example.cs) — ASP.NET Core `BackgroundService` + `Stopwatch` middleware

## Benchmark & Test Verification

All metrics below were measured locally against a production `@pulsescope/web` build (`next start`) backed by PostgreSQL 18. Full methodology and reproducible scripts are documented in [`docs/benchmark-results.md`](docs/benchmark-results.md).

| Verification / Benchmark Metric | Result |
| :--- | :--- |
| Ingestion Throughput (`30 VUs`, `25 events/batch`, `30s`) | **18,273.92 events/sec** (`730.96 req/sec`, `548,425` events persisted) |
| Ingestion Latency (`p50` / `p95` / `p99`) | **38.62 ms** / **58.27 ms** / **83.79 ms** |
| Ingestion Error Rate | **0.00%** (`21,937 / 21,937` returned `HTTP 202`) |
| Unit Tests (Vitest — SDK, SSRF, Worker State Machine, API) | **40 / 40 passed** (`8` test suites) |
| End-to-End & Accessibility Tests (Playwright) | **Passed** (`0` console errors, `0` page errors, `0` mobile overflow at `390x844`) |

## Dashboard Screenshots

### Triage-First Overview (Desktop)
Surfaces `DOWN` and `SLOW` services immediately at the top alongside the slowest cross-service routes ranked by `p95`/`p99`.

![PulseScope Overview Desktop](docs/screenshots/overview-desktop.png)

### Service Detail & Custom SVG Latency Chart
Zero external chart libraries: pure SVG `p50`/`p95`/`p99` time series with range switching (`15m`, `1h`, `24h`), threshold reference line, keyboard point inspection, and normalized route breakdown (`:id`).

![PulseScope Service Detail Chart](docs/screenshots/service-detail-chart.png)

### Mobile Triage View (`390x844`)
Tables reflow into stacked cards with `>= 44px` tap targets and zero horizontal overflow.

![PulseScope Overview Mobile](docs/screenshots/overview-mobile.png)

## Security & Reliability Design

- **SSRF Protection with Redirect Re-Validation:** Both the background health worker (`apps/worker`) and live ping tester (`POST /api/services/test-ping`) validate target URLs and resolved DNS records via `@pulsescope/shared`, blocking private CIDRs, loopback, and cloud metadata (`169.254.169.254`). Requests enforce `redirect: "manual"` and re-validate every `Location` hop. Localhost targets are allowed only when `NODE_ENV=development` and `ALLOW_LOCAL_TARGETS=true`.
- **Constant-Time API Key Authentication:** Raw API keys (`ps_live_...`) are displayed once upon service creation and never persisted. Only a 16-character lookup prefix and SHA-256 hex digest are stored in PostgreSQL and verified with `crypto.timingSafeEqual`.
- **Anti-Spam Incident State Machine:** `SERVICE_DOWN` requires 2 consecutive failed health checks before opening an `OPEN` incident; `SLOW_LATENCY` requires 3 consecutive 5-minute `p95` threshold breaches. Duplicate notifications are suppressed for a 15-minute cooldown window, and recovery alerts include exact total downtime duration.
- **Webhook Allowlisting:** Outbound alert dispatch strictly restricts HTTPS webhook URLs to official Discord (`discord.com`, `discordapp.com`) and Telegram (`api.telegram.org`) endpoints.

## Running Locally

### 1. Start PostgreSQL / TimescaleDB

```bash
cp .env.example .env
docker compose up -d
```

### 2. Install, Migrate, and Seed

```bash
npm install
npm run db:migrate
npm run db:seed
```

### 3. Run Dashboard & Health Worker

```bash
npm run dev:web
npm run dev:worker
```

Open `http://localhost:3000` to view the triage dashboard, or visit `http://localhost:3000/settings` to add a new API target and generate an ingestion key.

## Workspace Structure

```text
pulsescope/
├── apps/
│   ├── web/              # Next.js 15 triage UI, SVG charts, and /api/* routes
│   └── worker/           # Scheduled health checker, incident evaluator, Discord/Telegram notifier
├── packages/
│   ├── sdk-node/         # Non-blocking buffered Node/Express/Next telemetry SDK
│   └── shared/           # Shared SSRF validator, DNS checker, SHA-256 auth, webhook allowlist
├── sql/                  # Idempotent PostgreSQL / TimescaleDB schema
├── scripts/              # Migration and demo seed scripts
├── examples/             # Next.js (gitdaily-ai) & ASP.NET Core (BE-JAMPLUS) integration examples
├── tests/
│   ├── unit/             # 40 Vitest unit tests
│   ├── e2e/              # Playwright E2E + accessibility + mobile layout suite
│   └── load/             # k6 & portable Node.js ingestion benchmarks
└── docs/                 # Benchmark report and dashboard screenshots
```
