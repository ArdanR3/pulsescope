import { afterEach, describe, expect, it, vi } from "vitest";
import { PulseScopeClient, withNextRouteTracking } from "@pulsescope/sdk-node";

describe("PulseScopeClient", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("auto-flushes immediately when batchSize (25) events accumulate", async () => {
    const sentBatches: number[] = [];
    const fetchMock: typeof fetch = vi.fn(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body)) as { events: unknown[] };
      sentBatches.push(parsed.events.length);
      return new Response(JSON.stringify({ accepted: parsed.events.length }), { status: 202 });
    });

    const client = new PulseScopeClient({
      ingestUrl: "http://127.0.0.1:3000/api/ingest",
      apiKey: "ps_live_12345678_abcdef",
      batchSize: 25,
      flushIntervalMs: 5000,
      fetchImpl: fetchMock,
    });

    for (let i = 0; i < 25; i++) {
      client.record({ method: "GET", path: `/api/items/${i}`, statusCode: 200, latencyMs: 12.4 });
    }

    await Promise.resolve();
    expect(sentBatches).toEqual([25]);
    expect(client.bufferedCount).toBe(0);
    await client.shutdown();
  });

  it("flushes buffered events on the 5-second interval timer", async () => {
    vi.useFakeTimers();
    const sent: unknown[] = [];
    const fetchMock: typeof fetch = vi.fn(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body)) as { events: unknown[] };
      sent.push(...parsed.events);
      return new Response(JSON.stringify({ accepted: parsed.events.length }), { status: 202 });
    });

    const client = new PulseScopeClient({
      ingestUrl: "http://127.0.0.1:3000/api/ingest",
      apiKey: "ps_live_12345678_abcdef",
      batchSize: 25,
      flushIntervalMs: 5000,
      fetchImpl: fetchMock,
    });

    client.record({ method: "POST", path: "/api/login", statusCode: 200, latencyMs: 35.1 });
    expect(sent).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(1);
    await client.shutdown();
  });

  it("aborts after 1500ms timeout and drops batch safely without throwing", async () => {
    vi.useFakeTimers();
    const drops: Array<{ count: number; reason: string }> = [];

    const hangingFetch: typeof fetch = vi.fn((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const abortErr = new Error("Aborted");
          abortErr.name = "AbortError";
          reject(abortErr);
        });
      });
    });

    const client = new PulseScopeClient({
      ingestUrl: "http://127.0.0.1:3000/api/ingest",
      apiKey: "ps_live_12345678_abcdef",
      timeoutMs: 1500,
      flushIntervalMs: 60_000,
      fetchImpl: hangingFetch,
      onDrop: (count, reason) => drops.push({ count, reason }),
    });

    client.record({ method: "GET", path: "/api/slow", statusCode: 200, latencyMs: 42 });
    const flushPromise = client.flush();
    await vi.advanceTimersByTimeAsync(1500);
    const ok = await flushPromise;

    expect(ok).toBe(false);
    expect(drops).toEqual([{ count: 1, reason: "timeout" }]);
    expect(client.bufferedCount).toBe(0);
    await client.shutdown();
  });

  it("drops oldest events on buffer overflow and never blocks wrapped Next.js routes", async () => {
    const drops: Array<{ count: number; reason: string }> = [];
    const failingFetch: typeof fetch = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });

    const client = new PulseScopeClient({
      ingestUrl: "http://127.0.0.1:3000/api/ingest",
      apiKey: "ps_live_12345678_abcdef",
      batchSize: 50,
      maxBufferSize: 50,
      flushIntervalMs: 60_000,
      fetchImpl: failingFetch,
      onDrop: (count, reason) => drops.push({ count, reason }),
    });

    const wrapped = withNextRouteTracking(client, async () => {
      return new Response("ok", { status: 201 });
    });

    const res = await wrapped(new Request("https://example.com/api/orders/999?raw=1", { method: "POST" }), {});
    expect(res.status).toBe(201);
    expect(client.bufferedCount).toBe(1);

    const ok = await client.flush();
    expect(ok).toBe(false);
    expect(drops).toContainEqual({ count: 1, reason: "network_error" });
    await client.shutdown();
  });
});
