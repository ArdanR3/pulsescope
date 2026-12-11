# PulseScope — CV, Portfolio & LinkedIn Release Kit

- **Repositori GitHub:** https://github.com/ArdanR3/pulsescope
- **Live Demo (Vercel):** https://pulsescope-lovat.vercel.app
- **Dashboard Live:** https://pulsescope-lovat.vercel.app/dashboard
- **Tech Stack:** Next.js 15, TypeScript, PostgreSQL, TimescaleDB, Node.js, Zod, Vitest, Playwright, Docker, GitHub Actions

---

## 1. Poin CV ATS-Friendly (Bahasa Indonesia)

**PulseScope — Platform Observability & Monitoring API Ringan | [GITHUB](https://github.com/ArdanR3/pulsescope) | [DEMO](https://pulsescope-lovat.vercel.app) — 2026**
- Merancang monorepo observability TypeScript (`@pulsescope/sdk-node`, `apps/web` Next.js 15, `apps/worker`) dengan middleware kolektor non-blocking (normalisasi parameter angka/UUID ke `:id`, batching 5 detik / 25 event, timeout 1500 ms dengan drop aman) serta ingestion bulk `UNNEST` PostgreSQL yang teruji mencapai **18.273 event/detik** (`730,96 req/detik`, **p95 58,27 ms**, **p99 83,79 ms**, **0,00% error rate**).
- Membangun worker health check terjadwal dengan proteksi anti-SSRF (blokir IP privat, loopback, metadata `169.254.169.254`, validasi ulang DNS pada redirect manual) dan state machine insiden anti-spam (ambang 2x gagal / 3x p95, cooldown 15 menit, alert pemulihan Discord & Telegram), tervalidasi **40/40 unit test Vitest** dan GitHub Actions CI.
- Mengembangkan dashboard triase 4 grafik SVG buatan sendiri tanpa library chart eksternal (`percentile_cont` p50/p95/p99, throughput, rute terlambat, status HTTP) serta diagram arsitektur isometrik interaktif (**121 kB First Load JS**, lolos uji Playwright E2E dengan **0 console error** dan responsif `390x844`).

---

## 2. ATS-Friendly Resume Bullets (English)

**PulseScope — Lightweight API Observability & Latency Monitoring Platform | [GITHUB](https://github.com/ArdanR3/pulsescope) | [LIVE DEMO](https://pulsescope-lovat.vercel.app) — 2026**
- Architected a TypeScript monorepo (`@pulsescope/sdk-node`, Next.js 15 web app, background worker) with non-blocking request telemetry middleware (automatic numeric/UUID `:id` route normalization, 5s/25-event batching, 1500 ms safe-drop timeout) and PostgreSQL `UNNEST` bulk ingestion benchmarked at **18,273 events/sec** (`730.96 req/sec`, **58.27 ms p95**, **83.79 ms p99**, **0.00% error rate**).
- Engineered a scheduled health-check worker with strict SSRF protection (blocking private CIDRs, loopback, cloud metadata `169.254.169.254`, and DNS re-validation across manual redirects) plus an anti-spam incident state machine (2x failure / 3x p95 threshold, 15-minute cooldown, Discord & Telegram recovery alerts with downtime duration), verified by **40/40 Vitest unit tests** in GitHub Actions CI.
- Built a triage-first observability dashboard featuring 4 zero-dependency custom SVG charts backed by PostgreSQL `percentile_cont`, a 2-column SSRF-safe target onboarding wizard, and an interactive isometric SVG architecture anatomy deck (**121 kB First Load JS**, Playwright E2E passing with **0 console errors** and zero mobile overflow at `390x844`).

---

## 3. Kartu Portofolio & Studi Kasus Singkat (Problem -> Solution -> Impact)

- **Judul:** PulseScope — API Observability & Monitoring Platform
- **Ringkasan Kartu (2 baris):** Platform observability API ringan berbasis Next.js 15, TypeScript, dan PostgreSQL/TimescaleDB untuk memantau latensi p50/p95/p99, health check anti-SSRF, dan alert Discord/Telegram anti-spam.
- **Highlight Metrik:** `18.273 ev/s • p99 83,79 ms • 40/40 tests • 121 kB First Load JS`
- **Problem:** Banyak backend skala kecil hingga menengah kesulitan memantau latensi ekor (`p95`/`p99`) dan downtime layanan secara real-time tanpa memasang stack observability yang berat, mahal, atau memperlambat traffic produksi.
- **Solution:** Membangun monorepo end-to-end berisi SDK Node.js non-blocking (`5 baris` integrasi), API bulk ingestion berbasis autentikasi SHA-256 constant-time + query `UNNEST` PostgreSQL, worker health check terlindung SSRF dengan state machine anti-spam, serta dashboard 4 grafik SVG dan diagram arsitektur isometrik interaktif.
- **Impact:** Mampu menelan **18.273 event/detik** dengan latensi **p99 83,79 ms** dan **0,00% error**, lulus **40/40 unit test Vitest** dan **Playwright E2E** lintas desktop/mobile, serta berjalan super ringan di **121 kB First Load JS** lengkap dengan mode demo serverless otomatis di Vercel.

---

## 4. Draf Postingan LinkedIn

### Versi Bahasa Indonesia

Baru saja merilis **PulseScope** — platform observability dan monitoring API ringan yang saya bangun untuk memantau kesehatan layanan produksi tanpa bloat dan tanpa mengganggu traffic utama.

Banyak aplikasi web baru ketahuan lambat atau down setelah pengguna melapor. Untuk memahami siklus hidup software pasca-deploy, saya membangun keseluruhan pipeline observability dari awal menggunakan **TypeScript, Next.js 15, PostgreSQL / TimescaleDB, Zod, Vitest, dan Playwright**:

- **Non-blocking SDK (`@pulsescope/sdk-node`):** 5 baris pemasangan, normalisasi URL angka/UUID ke `:id`, batching 5 detik / 25 event, dan timeout 1500 ms dengan drop aman saat collector offline.
- **Bulk Ingestion Teruji:** Single-query PostgreSQL `UNNEST` dengan autentikasi `x-api-key` SHA-256 constant-time — terukur di **18.273 event/detik**, **p95 58,27 ms**, **p99 83,79 ms**, dan **0,00% error**.
- **SSRF-Safe Worker & Anti-Spam Alerts:** Memblokir IP privat, loopback, dan metadata `169.254.169.254` termasuk validasi ulang DNS di setiap redirect manual, lalu mengirim alert pemulihan Discord/Telegram dengan cooldown 15 menit.
- **Zero-Bloat Frontend (121 kB First Load JS):** 4 grafik SVG buatan sendiri berbasis `percentile_cont` PostgreSQL plus diagram arsitektur isometrik interaktif dengan `Explode View`.

Coba langsung Live Demo (termasuk tombol Explode View & 4 grafik dashboard):
https://pulsescope-lovat.vercel.app

Kode sumber lengkap & laporan benchmark:
https://github.com/ArdanR3/pulsescope

#SoftwareEngineering #BackendEngineering #Observability #NextJS #TypeScript #PostgreSQL #WebPerformance

---

### English Version

Just shipped **PulseScope** — a lightweight API observability and latency monitoring platform I built to understand and engineer production reliability beyond shipping frontend features.

Built end-to-end as a TypeScript monorepo with **Next.js 15, PostgreSQL / TimescaleDB, Node.js, Zod, Vitest, and Playwright**:

- **Non-blocking Collector SDK (`@pulsescope/sdk-node`):** 5-line integration, automatic numeric/UUID `:id` route normalization, 5s/25-event batching, and 1500 ms safe-drop timeout so app traffic is never blocked.
- **Benchmarked Bulk Ingestion:** Constant-time SHA-256 API key auth + single-query PostgreSQL `UNNEST` inserts — measured at **18,273 events/sec** (`730.96 req/sec`), **58.27 ms p95**, **83.79 ms p99**, and **0.00% error rate**.
- **SSRF-Safe Health Worker & Anti-Spam Alerting:** Blocks private CIDRs, loopback, and cloud metadata (`169.254.169.254`) with DNS re-validation across manual redirects, paired with a 15-minute cooldown incident state machine for Discord & Telegram.
- **Zero-Library UI (121 kB First Load JS):** 4 custom SVG charts powered directly by PostgreSQL `percentile_cont`, plus an interactive isometric SVG architecture breakdown with 3-layer `Explode View`.

Explore the Live Demo:
https://pulsescope-lovat.vercel.app

Source code, 40/40 unit tests & benchmark report:
https://github.com/ArdanR3/pulsescope

#SoftwareEngineering #Observability #TypeScript #NextJS #PostgreSQL #BackendDevelopment
