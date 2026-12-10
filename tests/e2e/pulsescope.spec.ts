import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "docs/screenshots");

test.describe("PulseScope E2E & Accessibility Flow", () => {
  test("creates a target service, ingests telemetry, renders charts, passes mobile/a11y checks, and captures screenshots", async ({
    page,
    request,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(String(err));
    });

    await page.setViewportSize({ width: 1280, height: 820 });

    // 1. Open /settings, test live health check, and register a new target service
    await page.goto("/settings", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: "Pengaturan Target API" })
    ).toBeVisible();

    const uniqueName = `BE-JAMPLUS API`;
    await page.getByLabel("Nama Layanan").fill(uniqueName);
    await page.getByLabel("Base URL").fill("http://127.0.0.1:3099");
    await page.getByLabel("Health Check Path").fill("/api/health");
    await page.getByLabel("Interval Cek (detik)").fill("30");
    await page.getByLabel("Ambang Latensi p95 (ms)").fill("400");

    // Live health check ping button (allowed in dev with ALLOW_LOCAL_TARGETS=true)
    await page.getByRole("button", { name: "Uji Health Check Langsung" }).click();
    await expect(page.getByText(/Health Check Berhasil \(HTTP 200\)/)).toBeVisible();

    // Save target and verify one-time API key panel appears
    await page.getByRole("button", { name: "Simpan Target & Buat API Key" }).click();
    const keyRegion = page.getByRole("region", {
      name: "API Key baru satu kali tampil",
    });
    await expect(keyRegion).toBeVisible();
    await expect(
      keyRegion.getByRole("button", { name: "Salin API Key" })
    ).toBeVisible();

    const rawApiKey = (await keyRegion.locator("code.api-key-value").textContent())?.trim() ?? "";
    expect(rawApiKey.startsWith("ps_live_")).toBe(true);

    const detailHref =
      (await keyRegion.getByRole("link", { name: "Buka Detail Layanan" }).getAttribute("href")) ?? "";
    expect(detailHref).toMatch(/^\/services\/[0-9a-f-]+$/i);

    // 2. Send realistic multi-bucket telemetry batches using the newly minted API key
    const now = Date.now();
    const batchEvents: Array<{
      method: string;
      routePattern: string;
      statusCode: number;
      latencyMs: number;
      recordedAt: string;
    }> = [];

    for (let bucket = 8; bucket >= 0; bucket -= 1) {
      const ts = new Date(now - bucket * 5 * 60_000 - 30_000).toISOString();
      const spike = bucket === 2 ? 260 : bucket === 1 ? 140 : 0;
      const samples = [
        { method: "GET", routePattern: "/api/orders/101", statusCode: 200, latencyMs: 42 + spike * 0.25 },
        { method: "GET", routePattern: "/api/orders/202", statusCode: 200, latencyMs: 68 + spike * 0.35 },
        { method: "POST", routePattern: "/api/orders", statusCode: 200, latencyMs: 125 + spike * 0.6 },
        { method: "POST", routePattern: "/api/reports/export", statusCode: 200, latencyMs: 310 + spike },
        {
          method: "POST",
          routePattern: "/api/reports/export",
          statusCode: bucket === 2 ? 502 : 200,
          latencyMs: 495 + spike,
        },
        { method: "GET", routePattern: "/api/inventory/998", statusCode: 200, latencyMs: 28 + spike * 0.2 },
      ];
      for (const s of samples) {
        batchEvents.push({ ...s, recordedAt: ts });
      }
    }

    const ingestRes = await request.post("/api/ingest", {
      headers: {
        "content-type": "application/json",
        "x-api-key": rawApiKey,
      },
      data: { events: batchEvents },
    });
    expect(ingestRes.status()).toBe(202);
    const ingestJson = (await ingestRes.json()) as { accepted: number };
    expect(ingestJson.accepted).toBe(batchEvents.length);

    // 3. Open Overview (/) and verify triage table, status badges, and slowest routes
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: "Overview Triase API" })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: uniqueName }).first()).toBeVisible();
    await expect(page.getByText("/api/reports/export").first()).toBeVisible();

    // Verify status badges pair color + explicit text label
    const badges = page.locator(".badge");
    expect(await badges.count()).toBeGreaterThan(0);
    const firstBadgeText = (await badges.first().textContent())?.trim() ?? "";
    expect(["UP", "SLOW", "DOWN", "BELUM ADA DATA"]).toContain(firstBadgeText);

    // Screenshot 1: Overview Desktop
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "overview-desktop.png"),
      fullPage: true,
    });

    // 4. Open Service Detail (/services/[id]) and verify SVG chart + range switching
    await page.goto(detailHref, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: uniqueName })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: /Bagaimana tren latensi p50, p95, dan p99 selama 1 jam terakhir\?/,
      })
    ).toBeVisible();

    const chartSvg = page.locator("svg.chart-svg");
    await expect(chartSvg).toBeVisible();
    expect(await chartSvg.locator("polyline").count()).toBe(3);

    // Verify normalized route pattern (:id) is shown in slowest endpoints table
    await expect(page.getByText("/api/orders/:id")).toBeVisible();

    // Screenshot 2: Service Detail + SVG Chart
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "service-detail-chart.png"),
      fullPage: true,
    });

    // Switch range to 15m and verify title updates cleanly
    await page.getByRole("button", { name: "15m" }).click();
    await expect(
      page.getByRole("heading", {
        name: /Bagaimana tren latensi p50, p95, dan p99 selama 15 menit terakhir\?/,
      })
    ).toBeVisible();

    // 5. Verify /incidents page loads cleanly
    await page.goto("/incidents", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: "Riwayat Insiden & Downtime" })
    ).toBeVisible();

    // 6. Accessibility & Mobile Viewport (390x844) audit
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "networkidle" });

    const mobileMetrics = await page.evaluate(() => {
      const scrollWidth = document.documentElement.scrollWidth;
      const innerWidth = window.innerWidth;
      const buttons = Array.from(document.querySelectorAll("a.btn, button.btn, a.nav-link"));
      const smallTargets = buttons
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return { text: (el.textContent || "").trim(), height: Math.round(rect.height) };
        })
        .filter((item) => item.height > 0 && item.height < 44);
      return { scrollWidth, innerWidth, smallTargets };
    });

    expect(mobileMetrics.scrollWidth).toBeLessThanOrEqual(mobileMetrics.innerWidth);
    expect(mobileMetrics.smallTargets).toEqual([]);

    // Keyboard Tab focus progression check
    await page.keyboard.press("Tab");
    const firstFocusedTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
    expect(["A", "BUTTON"]).toContain(firstFocusedTag);
    await page.keyboard.press("Tab");
    const secondFocusedTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
    expect(["A", "BUTTON"]).toContain(secondFocusedTag);

    // Screenshot 3: Mobile 390x844 Overview
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "overview-mobile.png"),
      fullPage: true,
    });

    // Also verify zero horizontal overflow on mobile detail page
    await page.goto(detailHref, { waitUntil: "networkidle" });
    const detailOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    expect(detailOverflow).toBe(true);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
