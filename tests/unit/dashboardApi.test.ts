import { describe, expect, it, vi } from "vitest";
import { verifyApiKeyHash } from "@pulsescope/shared";
import type { Queryable } from "@web/lib/db";
import {
  createMonitoredService,
  deriveServiceStatus,
  executeSsrfSafePing,
  formatDurationMs,
  generateServiceApiKey,
  parseMetricsRange,
  sortServicesForTriage,
  type ServiceOverviewItem,
} from "@web/lib/dashboard";

const publicDns = async () => [{ address: "93.184.216.34" }];

describe("dashboard helpers — API key generation, range parsing, and triage sorting", () => {
  it("generates one-time API keys with verifiable SHA-256 hash and prefix", () => {
    const { rawKey, prefix, hash } = generateServiceApiKey();
    expect(rawKey.startsWith("ps_live_")).toBe(true);
    expect(prefix).toBe(rawKey.slice(0, 16));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyApiKeyHash(rawKey, hash)).toBe(true);
    expect(verifyApiKeyHash(`${rawKey}x`, hash)).toBe(false);
  });

  it("parses metrics ranges safely and defaults invalid inputs to 1h", () => {
    expect(parseMetricsRange("15m")).toBe("15m");
    expect(parseMetricsRange("1h")).toBe("1h");
    expect(parseMetricsRange("24h")).toBe("24h");
    expect(parseMetricsRange("7d")).toBe("1h");
    expect(parseMetricsRange(null)).toBe("1h");
  });

  it("derives status accurately and sorts DOWN and SLOW ahead of UP", () => {
    expect(
      deriveServiceStatus({
        latestCheckUp: false,
        p95Ms: 100,
        latencyThresholdMs: 500,
        hasOpenDownIncident: false,
        hasOpenSlowIncident: false,
      })
    ).toBe("DOWN");

    expect(
      deriveServiceStatus({
        latestCheckUp: true,
        p95Ms: 650,
        latencyThresholdMs: 500,
        hasOpenDownIncident: false,
        hasOpenSlowIncident: false,
      })
    ).toBe("SLOW");

    expect(
      deriveServiceStatus({
        latestCheckUp: true,
        p95Ms: 120,
        latencyThresholdMs: 500,
        hasOpenDownIncident: false,
        hasOpenSlowIncident: false,
      })
    ).toBe("UP");

    const baseItem: ServiceOverviewItem = {
      id: "1",
      name: "A",
      baseUrl: "https://a.example.com",
      healthPath: "/health",
      apiKeyPrefix: "ps_live_aaaaaaaa",
      hasWebhook: false,
      checkIntervalSec: 30,
      latencyThresholdMs: 500,
      status: "UP",
      uptime24hPct: 100,
      totalChecks24h: 10,
      latestCheckUp: true,
      latestCheckStatus: 200,
      latestCheckMs: 40,
      latestCheckedAt: null,
      p50Ms1h: 20,
      p95Ms1h: 100,
      p99Ms1h: 150,
      errorRate5xx1h: 0,
      totalRequests1h: 100,
      openIncidentCount: 0,
      createdAt: "2026-04-01T00:00:00.000Z",
    };

    const sorted = sortServicesForTriage([
      { ...baseItem, id: "up-fast", name: "Up Fast", status: "UP", p95Ms1h: 80 },
      { ...baseItem, id: "slow-1", name: "Slow API", status: "SLOW", p95Ms1h: 720 },
      { ...baseItem, id: "down-1", name: "Down API", status: "DOWN", p95Ms1h: 50 },
      { ...baseItem, id: "up-slow", name: "Up Slower", status: "UP", p95Ms1h: 240 },
    ]);

    expect(sorted.map((s) => s.id)).toEqual([
      "down-1",
      "slow-1",
      "up-slow",
      "up-fast",
    ]);
    expect(formatDurationMs(195_000)).toBe("3m 15d");
  });
});

describe("createMonitoredService — SSRF validation and hashed key storage", () => {
  it("stores SHA-256 hash instead of raw key and returns raw key once", async () => {
    const recordedQueries: Array<{ text: string; values?: unknown[] }> = [];
    const mockDb: Queryable = {
      query: async (text, values) => {
        recordedQueries.push({ text, values });
        return {
          rows: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              name: "Checkout API",
              base_url: "https://checkout.example.com",
              health_path: "/api/health",
              api_key_prefix: values?.[3],
              alert_webhook_url: values?.[5],
              check_interval_sec: values?.[6],
              latency_threshold_ms: values?.[7],
              created_at: new Date("2026-04-01T10:00:00.000Z"),
            },
          ],
          rowCount: 1,
          command: "INSERT",
          oid: 0,
          fields: [],
        } as never;
      },
    };

    const outcome = await createMonitoredService(
      mockDb,
      {
        name: "Checkout API",
        baseUrl: "https://checkout.example.com/",
        healthPath: "api/health",
        checkIntervalSec: 30,
        latencyThresholdMs: 450,
        alertWebhookUrl: "https://discord.com/api/webhooks/999/token",
      },
      {
        ssrfOptions: { nodeEnv: "production" },
        dnsLookup: publicDns,
      }
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.apiKey.startsWith("ps_live_")).toBe(true);
    const storedHash = String(recordedQueries[0]?.values?.[4]);
    expect(storedHash).not.toBe(outcome.apiKey);
    expect(verifyApiKeyHash(outcome.apiKey, storedHash)).toBe(true);
  });

  it("rejects SSRF base URLs and unauthorized alert webhooks before hitting DB", async () => {
    const querySpy = vi.fn();
    const mockDb: Queryable = { query: querySpy };

    const ssrfOutcome = await createMonitoredService(
      mockDb,
      {
        name: "Metadata Leak",
        baseUrl: "http://169.254.169.254",
        healthPath: "/latest/meta-data/",
      },
      { ssrfOptions: { nodeEnv: "production" }, dnsLookup: publicDns }
    );
    expect(ssrfOutcome.ok).toBe(false);
    if (!ssrfOutcome.ok) expect(ssrfOutcome.status).toBe(400);

    const badWebhookOutcome = await createMonitoredService(
      mockDb,
      {
        name: "Valid Target Bad Hook",
        baseUrl: "https://api.example.com",
        healthPath: "/health",
        alertWebhookUrl: "https://evil.example.com/hook",
      },
      { ssrfOptions: { nodeEnv: "production" }, dnsLookup: publicDns }
    );
    expect(badWebhookOutcome.ok).toBe(false);
    if (!badWebhookOutcome.ok) expect(badWebhookOutcome.status).toBe(400);

    expect(querySpy).not.toHaveBeenCalled();
  });
});

describe("executeSsrfSafePing — direct live test button protection", () => {
  it("blocks redirect bypass to cloud metadata and returns healthy status on valid target", async () => {
    const redirectFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      })
    );

    const blocked = await executeSsrfSafePing("https://api.example.com", "/health", {
      ssrfOptions: { nodeEnv: "production" },
      dnsLookup: publicDns,
      fetchFn: redirectFetch,
    });
    expect(blocked.isUp).toBe(false);
    expect(blocked.blockedBySsrf).toBe(true);
    expect(redirectFetch).toHaveBeenCalledTimes(1);

    const okFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const okRes = await executeSsrfSafePing("https://api.example.com", "/api/health", {
      ssrfOptions: { nodeEnv: "production" },
      dnsLookup: publicDns,
      fetchFn: okFetch,
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.isUp).toBe(true);
    expect(okRes.httpStatus).toBe(200);
    expect(okRes.blockedBySsrf).toBe(false);
  });
});
