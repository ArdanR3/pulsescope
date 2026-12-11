import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "docs/screenshots");

test.describe("PulseScope Anatomy Deck, Wizard & 4-Chart Dashboard E2E", () => {
  test("interacts with PULSESCOPE-01 Anatomy Deck, completes 2-column wizard, ingests telemetry, verifies 4 charts and mobile a11y", async ({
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

    // 1. Open Warm Editorial Studio Anatomy Showcase (/) and test stage tabs + Explode View + keyboard shortcuts
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByText("FIG 01")).toBeVisible();
    await expect(page.getByText("PULSESCOPE-01 · ARCHITECTURE")).toBeVisible();
    await expect(page.locator("svg.anatomy-svg")).toBeVisible();

    // Click stage tabs (01 SDK, 02 Ingest, 04 Worker, 05 Alert) and confirm live color-synced telemetry strip updates
    await page.getByRole("tab", { name: "01 SDK" }).click();
    await expect(page.getByText("STREAMING", { exact: true })).toBeVisible();

    await page.getByRole("tab", { name: "02 Ingest" }).click();
    await expect(page.getByText("02 · Bulk Ingest", { exact: true })).toBeVisible();
    await expect(page.getByText("18.2K EV/S", { exact: true })).toBeVisible();

    await page.getByRole("tab", { name: "04 Worker" }).click();
    await expect(page.getByText("SSRF LOCKED", { exact: true })).toBeVisible();

    await page.getByRole("tab", { name: "05 Alert" }).click();
    await expect(page.getByText("05 · Alert Dispatcher", { exact: true })).toBeVisible();

    // Test keyboard ArrowLeft cycles back to 04 Worker
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByText("04 · SSRF Worker", { exact: true })).toBeVisible();

    // Test Explode View pill button -> Satukan View & keyboard shortcut E
    const explodeBtn = page.getByRole("button", { name: /Explode View/i });
    await explodeBtn.click();
    await expect(page.getByRole("button", { name: /Satukan View/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await page.waitForTimeout(560);

    // Toggle back to assembled via keyboard 'e' and select 03 PGSQL for crisp default screenshot
    await page.keyboard.press("e");
    await expect(page.getByRole("button", { name: /Explode View/i })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    await page.getByRole("tab", { name: "03 PGSQL" }).click();
    await page.waitForTimeout(560);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "landing-anatomy-deck.png"),
      fullPage: false,
    });

    // 2. Navigate to /dashboard, verify GitDaily AI + 4 custom SVG charts, and open 2-column Wizard Modal
    await page.getByRole("link", { name: /Buka Dashboard/ }).first().click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByRole("heading", { name: /Overview Triase API/ })).toBeVisible();
    await expect(page.getByText("GitDaily AI").first()).toBeVisible();
    await expect(page.getByText("BE-JAMPLUS")).toHaveCount(0);
    await expect(page.getByText(/Tren Latensi API/i)).toBeVisible();
    await expect(page.getByText(/Throughput & Ingestion Rate/i)).toBeVisible();
    await expect(page.getByText(/Rute Terlambat/i).first()).toBeVisible();
    await expect(page.getByText(/HTTP Status Codes & Errors/i)).toBeVisible();

    await page.getByRole("button", { name: /\+ Tambah Target/ }).click();
    const dialog = page.getByRole("dialog", { name: "Tambah Target API" });
    await expect(dialog).toBeVisible();

    const uniqueName = "PulseScope Local Test API";
    await dialog.getByLabel("Nama Layanan").fill(uniqueName);
    await dialog.getByLabel("Base URL").fill("http://127.0.0.1:3099");
    await dialog.getByLabel("Health Check Path").fill("/api/health");

    // Verify live summary in dark left column updates
    await expect(dialog.locator(".wizard-sidebar")).toContainText(uniqueName);

    // Screenshot 2: Two-column Wizard Modal
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "wizard-modal-2col.png"),
      fullPage: false,
    });

    // Step 2: Live SSRF-safe Health Check
    await dialog.getByRole("button", { name: /Lanjut/ }).click();
    await expect(dialog.getByText("LANGKAH 2 DARI 4")).toBeVisible();
    await dialog.getByRole("button", { name: "Uji Health Check Langsung" }).click();
    await expect(dialog.getByText(/Health Check Berhasil \(HTTP 200\)/)).toBeVisible();

    // Step 3: Alert & Threshold -> Submit
    await dialog.getByRole("button", { name: /Lanjut/ }).click();
    await expect(dialog.getByText("LANGKAH 3 DARI 4")).toBeVisible();
    await dialog.getByLabel("Interval Cek (detik)").fill("30");
    await dialog.getByLabel("Ambang Latensi p95 (ms)").fill("400");
    await dialog.getByRole("button", { name: /Simpan & Buat API Key/ }).click();

    // Step 4: One-Time API Key & 5-line SDK confirmation
    const keyRegion = dialog.getByRole("region", {
      name: "API Key baru satu kali tampil",
    });
    await expect(keyRegion).toBeVisible();
    await expect(keyRegion.getByRole("button", { name: "Salin API Key" })).toBeVisible();

    const rawApiKey = (await keyRegion.locator("code.api-key-value").textContent())?.trim() ?? "";
    expect(rawApiKey.startsWith("ps_live_")).toBe(true);

    const detailHref =
      (await dialog.getByRole("link", { name: /Buka Detail Layanan/ }).getAttribute("href")) ?? "";
    expect(detailHref).toMatch(/^\/services\/[0-9a-f-]+$/i);

    await dialog.getByRole("button", { name: "Selesai" }).click();
    await expect(dialog).not.toBeVisible();

    // 3. Ingest realistic multi-bucket telemetry using the minted API key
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

    // 4. Reload /dashboard and verify triage view + capture screenshot 3
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByRole("link", { name: uniqueName }).first()).toBeVisible();
    await expect(page.getByText("/api/reports/export").first()).toBeVisible();

    const badges = page.locator(".badge");
    expect(await badges.count()).toBeGreaterThan(0);
    const firstBadgeText = (await badges.first().textContent())?.trim() ?? "";
    expect(["UP", "SLOW", "DOWN", "BELUM ADA DATA"]).toContain(firstBadgeText);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "overview-desktop.png"),
      fullPage: true,
    });

    // 5. Open /services/[id], verify warm orange-charcoal SVG chart & range switching
    await page.goto(detailHref, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: uniqueName })).toBeVisible();
    const chartSvg = page.locator("svg.chart-svg");
    await expect(chartSvg).toBeVisible();
    expect(await chartSvg.locator("polyline").count()).toBe(3);
    await expect(page.getByText("/api/orders/:id")).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "service-detail-chart.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: "15m" }).click();
    await expect(
      page.getByRole("heading", {
        name: /Bagaimana tren latensi p50, p95, dan p99 selama 15 menit terakhir\?/,
      })
    ).toBeVisible();

    // 6. Verify /incidents and /settings load cleanly
    await page.goto("/incidents", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Riwayat Insiden & Downtime/ })).toBeVisible();

    await page.goto("/settings", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Pengaturan Target API/ })).toBeVisible();

    // 7. Mobile 390x844 horizontal overflow + 44px touch target + Tab focus checks
    await page.setViewportSize({ width: 390, height: 844 });
    for (const mobilePath of ["/", "/dashboard", detailHref]) {
      await page.goto(mobilePath, { waitUntil: "networkidle" });
      const check = await page.evaluate(() => {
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

      expect(check.scrollWidth).toBeLessThanOrEqual(check.innerWidth);
      expect(check.smallTargets).toEqual([]);

      if (mobilePath === "/dashboard") {
        await page.keyboard.press("Tab");
        const focusedTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
        expect(["A", "BUTTON"]).toContain(focusedTag);
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, "overview-mobile.png"),
          fullPage: true,
        });
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
