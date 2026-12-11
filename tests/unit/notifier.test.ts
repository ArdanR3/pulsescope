import { describe, expect, it, vi } from "vitest";
import { sendAlertNotification } from "@worker/notifier";
import { PulseScopeWorker } from "@worker/scheduler";
import type { OpenIncidentRecord } from "@worker/incidentEvaluator";
import type {
  InsertHealthCheckInput,
  MonitoredServiceRecord,
  OpenIncidentInput,
  RecentLatencySnapshot,
  WorkerRepository,
} from "@worker/repository";

describe("sendAlertNotification — Discord & Telegram allowlist and error safety", () => {
  it("dispatches formatted JSON payload to official Discord webhook", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, { status: 204 })
    );

    const res = await sendAlertNotification(
      "https://discord.com/api/webhooks/123456789/secret-token",
      "[ALERT: SERVICE_DOWN] Demo API failed 2 checks",
      { fetchFn: fetchMock }
    );

    expect(res.ok).toBe(true);
    expect(res.provider).toBe("discord");
    expect(res.blockedByAllowlist).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://discord.com/api/webhooks/123456789/secret-token");
    expect(init?.redirect).toBe("manual");
    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody.username).toBe("PulseScope Alerts");
    expect(parsedBody.content).toContain("SERVICE_DOWN");
  });

  it("dispatches formatted JSON payload to official Telegram Bot API", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    const res = await sendAlertNotification(
      "https://api.telegram.org/bot12345:AAABBB/sendMessage?chat_id=-100998877",
      "[RESOLVED] Demo API recovered after 3m 10s",
      { fetchFn: fetchMock }
    );

    expect(res.ok).toBe(true);
    expect(res.provider).toBe("telegram");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.telegram.org/bot12345:AAABBB/sendMessage");
    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody).toEqual({
      chat_id: "-100998877",
      text: "[RESOLVED] Demo API recovered after 3m 10s",
    });
  });

  it("blocks non-allowlisted webhook domains without calling fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();

    const invalidHost = await sendAlertNotification(
      "https://webhook.evil.example/hook",
      "test",
      { fetchFn: fetchMock }
    );
    expect(invalidHost.ok).toBe(false);
    expect(invalidHost.blockedByAllowlist).toBe(true);

    const insecureDiscord = await sendAlertNotification(
      "http://discord.com/api/webhooks/123/abc",
      "test",
      { fetchFn: fetchMock }
    );
    expect(insecureDiscord.ok).toBe(false);
    expect(insecureDiscord.blockedByAllowlist).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("catches HTTP errors and network failures safely without throwing", async () => {
    const failingFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(new Response("Rate limited", { status: 429 }));

    const netErr = await sendAlertNotification(
      "https://discord.com/api/webhooks/123/abc",
      "alert 1",
      { fetchFn: failingFetch }
    );
    expect(netErr.ok).toBe(false);
    expect(netErr.error).toContain("ECONNRESET");

    const httpErr = await sendAlertNotification(
      "https://discord.com/api/webhooks/123/abc",
      "alert 2",
      { fetchFn: failingFetch }
    );
    expect(httpErr.ok).toBe(false);
    expect(httpErr.httpStatus).toBe(429);
  });
});

describe("PulseScopeWorker — scheduler orchestration and fault isolation", () => {
  it("respects check_interval_sec, opens/resolves incidents, and survives notification errors", async () => {
    const service: MonitoredServiceRecord = {
      id: "svc-gitdaily",
      name: "GitDaily AI",
      baseUrl: "https://gitdaily-ai.vercel.app",
      healthPath: "/api/health",
      alertWebhookUrl: "https://discord.com/api/webhooks/111/222",
      checkIntervalSec: 30,
      latencyThresholdMs: 500,
    };

    const healthChecks: InsertHealthCheckInput[] = [];
    const openIncidents = new Map<string, OpenIncidentRecord>();
    const resolvedSummaries: string[] = [];

    const mockRepo: WorkerRepository = {
      listMonitoredServices: async () => [service],
      insertHealthCheck: async (input) => {
        healthChecks.push(input);
      },
      findOpenIncident: async (serviceId, ruleType) =>
        openIncidents.get(`${serviceId}:${ruleType}`) ?? null,
      openIncident: async (input: OpenIncidentInput) => {
        const rec: OpenIncidentRecord = {
          id: `inc-${openIncidents.size + 1}`,
          serviceId: input.serviceId,
          ruleType: input.ruleType,
          status: "OPEN",
          summary: input.summary,
          openedAt: input.openedAt,
          lastNotifiedAt: input.lastNotifiedAt,
        };
        openIncidents.set(`${input.serviceId}:${input.ruleType}`, rec);
        return rec;
      },
      touchIncidentNotified: async (incidentId, notifiedAt) => {
        for (const rec of openIncidents.values()) {
          if (rec.id === incidentId) {
            rec.lastNotifiedAt = notifiedAt;
          }
        }
      },
      resolveIncident: async (incidentId, _resolvedAt, summary) => {
        for (const [key, rec] of openIncidents.entries()) {
          if (rec.id === incidentId) {
            openIncidents.delete(key);
            resolvedSummaries.push(summary);
          }
        }
      },
      queryRecentP95: async (): Promise<RecentLatencySnapshot> => ({
        sampleCount: 10,
        p95Ms: 120,
      }),
    };

    const statuses = [false, false, false, true];
    let idx = 0;
    const notifications: string[] = [];

    const worker = new PulseScopeWorker({
      repository: mockRepo,
      healthCheckFn: async (_url, opts) => {
        const up = statuses[Math.min(idx++, statuses.length - 1)]!;
        return {
          isUp: up,
          httpStatus: up ? 200 : 503,
          responseMs: 42,
          errorMessage: up ? null : "HTTP 503",
          blockedBySsrf: false,
          checkedAt: opts?.now?.() ?? new Date(),
        };
      },
      notifyFn: async (_url, message) => {
        notifications.push(message);
        // Simulate webhook outage on first alert to verify worker does not crash
        return notifications.length === 1
          ? { ok: false, provider: "discord", blockedByAllowlist: false, error: "Network down" }
          : { ok: true, provider: "discord", httpStatus: 204, blockedByAllowlist: false };
      },
      logger: { info: () => {}, warn: () => {}, error: () => {} },
    });

    const t0 = new Date("2026-04-01T10:00:00.000Z");
    await worker.tickOnce(t0); // 1st failure -> no alert
    await worker.tickOnce(new Date(t0.getTime() + 10_000)); // skipped: < 30s interval
    expect(healthChecks).toHaveLength(1);
    expect(notifications).toHaveLength(0);

    await worker.tickOnce(new Date(t0.getTime() + 30_000)); // 2nd failure -> OPEN + notify
    expect(healthChecks).toHaveLength(2);
    expect(notifications).toHaveLength(1);
    expect(openIncidents.has(`${service.id}:SERVICE_DOWN`)).toBe(true);

    await worker.tickOnce(new Date(t0.getTime() + 60_000)); // 3rd failure -> cooldown suppresses
    expect(healthChecks).toHaveLength(3);
    expect(notifications).toHaveLength(1);

    await worker.tickOnce(new Date(t0.getTime() + 120_000)); // Recovery after 90s -> RESOLVED + notify
    expect(healthChecks).toHaveLength(4);
    expect(notifications).toHaveLength(2);
    expect(notifications[1]).toContain("1m 30s");
    expect(openIncidents.size).toBe(0);
    expect(resolvedSummaries[0]).toContain("1m 30s");

    await worker.stop();
  });
});
