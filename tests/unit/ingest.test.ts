import { describe, expect, it, vi } from "vitest";
import { hashApiKey } from "@web/lib/security";
import { processIngestRequest, type ValidatedIngestEvent } from "@web/lib/metrics";

describe("POST /api/ingest processing", () => {
  const validKey = "ps_live_demo1234_999999999999999999999999999999999999999999999999";
  const validService = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "GitDaily AI",
    api_key_hash: hashApiKey(validKey),
  };

  it("rejects missing or wrong x-api-key with 401", async () => {
    const insertSpy = vi.fn();
    const res1 = await processIngestRequest({
      apiKey: null,
      payload: { events: [] },
      findServiceByPrefix: async () => validService,
      insertBatch: insertSpy,
    });
    expect(res1.status).toBe(401);

    const res2 = await processIngestRequest({
      apiKey: "ps_live_demo1234_wrongsecret0000000000000000000000000000000000000000",
      payload: { events: [] },
      findServiceByPrefix: async () => validService,
      insertBatch: insertSpy,
    });
    expect(res2.status).toBe(401);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("rejects invalid payloads and batches over 100 events with 400", async () => {
    const insertSpy = vi.fn();
    const badLatency = await processIngestRequest({
      apiKey: validKey,
      payload: {
        events: [{ method: "GET", routePattern: "/api/repos", statusCode: 200, latencyMs: -5 }],
      },
      findServiceByPrefix: async () => validService,
      insertBatch: insertSpy,
    });
    expect(badLatency.status).toBe(400);

    const tooMany = await processIngestRequest({
      apiKey: validKey,
      payload: {
        events: Array.from({ length: 101 }, () => ({
          method: "GET",
          routePattern: "/api/health",
          statusCode: 200,
          latencyMs: 12,
        })),
      },
      findServiceByPrefix: async () => validService,
      insertBatch: insertSpy,
    });
    expect(tooMany.status).toBe(400);
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("normalizes routes and calls single bulk insert on valid authenticated batch", async () => {
    let insertedEvents: ValidatedIngestEvent[] = [];
    const insertSpy = vi.fn(async (_serviceId: string, events: ValidatedIngestEvent[]) => {
      insertedEvents = events;
      return events.length;
    });

    const res = await processIngestRequest({
      apiKey: validKey,
      payload: {
        events: [
          {
            method: "get",
            routePattern: "/api/repos/550e8400-e29b-41d4-a716-446655440000/commits/17?page=1",
            statusCode: 200,
            latencyMs: 48.25,
          },
          {
            method: "POST",
            routePattern: "/api/webhooks/8821",
            statusCode: 500,
            latencyMs: 310.7,
          },
        ],
      },
      findServiceByPrefix: async () => validService,
      insertBatch: insertSpy,
    });

    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ accepted: 2, serviceName: "GitDaily AI" });
    expect(insertSpy).toHaveBeenCalledTimes(1);
    expect(insertedEvents[0]?.method).toBe("GET");
    expect(insertedEvents[0]?.routePattern).toBe("/api/repos/:id/commits/:id");
    expect(insertedEvents[1]?.routePattern).toBe("/api/webhooks/:id");
  });
});
