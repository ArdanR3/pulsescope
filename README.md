# pulsescope.

**Live Demo:** https://pulsescope-lovat.vercel.app · **Dashboard:** https://pulsescope-lovat.vercel.app/dashboard

Lightweight API observability, latency percentile (`p50`/`p95`/`p99`) monitoring, scheduled health checks, and anti-spam incident alerting built with TypeScript, Next.js 15, interactive SVG technical anatomy UI, and PostgreSQL / TimescaleDB.

Designed to monitor production backends (Express and Next.js Route Handlers) without blocking application traffic or adding heavy observability vendor lock-in.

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
|  - Interactive Anatomy Deck   |          |  - Scheduled GET health checks    |
|  - 4-Chart Triage Dashboard   |          |  - SSRF + manual redirect guard   |
|  - 2-Column Add Target Wizard |          |  - SERVICE_DOWN (2x) / p95 (3x)   |
|  - Constant-time SHA-256 auth |          |  - 15m cooldown + Discord/Telegram|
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

Additional copy-paste integration example is available in:
- [`examples/nextjs-gitdaily-integration.ts`](examples/nextjs-gitdaily-integration.ts) — Next.js App Router Route Handler wrapper

## Benchmark & Test Verification

All metrics below were measured locally against a production `@pulsescope/web` build (`next start`) backed by PostgreSQL 18. Full methodology and reproducible scripts are documented in [`docs/benchmark-results.md`](docs/benchmark-results.md).

| Verification / Benchmark Metric | Result |
| :--- | :--- |
| Ingestion Throughput (`30 VUs`, `25 events/batch`, `30s`) | **18.273 event/detik** (`730,96 req/detik`, `548.425` event tersimpan) |
| Ingestion Latency (`p50` / `p95` / `p99`) | **38,62 ms** / **58,27 ms** / **83,79 ms** |
| Ingestion Error Rate | **0,00%** (`21.937 / 21.937` mengembalikan `HTTP 202`) |
| Unit Tests (Vitest — SDK, SSRF, Worker State Machine, API) | **40 / 40 lulus** (`8` test suites) |
| End-to-End & Accessibility Tests (Playwright) | **Lulus** (`0` console error, `0` page error, `0` horizontal overflow pada `390x844`) |
| Landing Bundle Size (Zero WebGL / Zero Chart Libraries) | **9,2 kB route** / **121 kB First Load JS** |

## Interface Gallery

### Interactive Isometric Architecture Anatomy (`/`)
Warm editorial architectural studio SVG showcase (`FIG 01 | PULSESCOPE-01 · ARCHITECTURE`) depicting all 5 PulseScope pipeline stations (`01 SDK Collector` → `02 Bulk Ingest` → `03 TimescaleDB / PostgreSQL` → `04 SSRF-Safe Worker & DNS` → `05 Alert Dispatcher`) with mechanical hover-to-inspect breakdowns, live animated data packets, 5-stage synchronized color accents, 3-layer radial `Explode View` (`Satukan View`) with dashed projection drop-lines, keyboard navigation (`←`/`→` and `E`), and copyable SDK quickstart.

![PulseScope Interactive Isometric Architecture](docs/screenshots/landing-anatomy-deck.png)

### Triage-First Overview & 4 Custom SVG Charts (`/dashboard`)
Warm editorial surface prioritizing `DOWN` and `SLOW` services alongside 4 zero-dependency SVG analytics panels (`Tren Latensi p50/p95/p99`, `Throughput & Ingestion Rate`, `Rute Terlambat Horizontal Bar`, and `HTTP Status Codes & Errors Donut`).

![PulseScope Overview Desktop](docs/screenshots/overview-desktop.png)

### Two-Column Add Target Wizard Modal
Dark charcoal stepper and live configuration summary paired with a clean 4-step form featuring live SSRF-protected health checks and one-time SHA-256 API key provisioning.

![PulseScope 2-Column Wizard Modal](docs/screenshots/wizard-modal-2col.png)

### Service Detail & Custom SVG Latency Chart (`/services/[id]`)
Zero external chart libraries: high-contrast charcoal, burnt orange, and crimson SVG time-series chart (`p50`/`p95`/`p99`) with pill range switching (`15m`, `1h`, `24h`), threshold reference line, keyboard point inspection, and normalized route breakdown (`:id`).

![PulseScope Service Detail Chart](docs/screenshots/service-detail-chart.png)

### Mobile Triage View (`390x844`)
Tables reflow into clean vertical cards with `>= 44px` tap targets and zero horizontal overflow.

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

Open `http://localhost:3000` for the interactive `PULSESCOPE-01` Telemetry Deck Anatomy, or go directly to `http://localhost:3000/dashboard` for live API triage and charts.

## Workspace Structure

```text
pulsescope/
├── apps/
│   ├── web/              # Next.js 15 Anatomy Deck, 4-chart triage UI, wizard modal, /api/* routes
│   └── worker/           # Scheduled health checker, incident evaluator, Discord/Telegram notifier
├── packages/
│   ├── sdk-node/         # Non-blocking buffered Node/Express/Next telemetry SDK
│   └── shared/           # Shared SSRF validator, DNS checker, SHA-256 auth, webhook allowlist
├── sql/                  # Idempotent PostgreSQL / TimescaleDB schema
├── scripts/              # Migration and demo seed scripts
├── examples/             # Next.js (gitdaily-ai) Route Handler integration example
├── tests/
│   ├── unit/             # 40 Vitest unit tests
│   ├── e2e/              # Playwright E2E + accessibility + mobile layout suite
│   └── load/             # k6 & portable Node.js ingestion benchmarks
└── docs/                 # Benchmark report and production UI screenshots
```
