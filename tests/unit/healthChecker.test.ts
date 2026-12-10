import { describe, expect, it, vi } from "vitest";
import {
  buildTargetHealthUrl,
  executeHealthCheck,
} from "@worker/healthChecker";

const publicDnsLookup = async () => [{ address: "93.184.216.34" }];

describe("buildTargetHealthUrl", () => {
  it("normalizes trailing and leading slashes safely", () => {
    expect(buildTargetHealthUrl("https://api.example.com/", "/api/health")).toBe(
      "https://api.example.com/api/health"
    );
    expect(buildTargetHealthUrl("https://api.example.com", "health")).toBe(
      "https://api.example.com/health"
    );
  });
});

describe("executeHealthCheck — SSRF, redirect protection, and timeout", () => {
  it("marks a healthy public HTTPS endpoint as UP", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    const result = await executeHealthCheck("https://api.example.com/api/health", {
      ssrfOptions: { nodeEnv: "production", allowLocalTargetsEnv: "false" },
      dnsLookup: publicDnsLookup,
      fetchFn: fetchMock,
    });

    expect(result.isUp).toBe(true);
    expect(result.httpStatus).toBe(200);
    expect(result.errorMessage).toBeNull();
    expect(result.blockedBySsrf).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.redirect).toBe("manual");
  });

  it("marks HTTP 500 responses as DOWN", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("Internal Error", { status: 500 })
    );

    const result = await executeHealthCheck("https://api.example.com/api/health", {
      ssrfOptions: { nodeEnv: "production" },
      dnsLookup: publicDnsLookup,
      fetchFn: fetchMock,
    });

    expect(result.isUp).toBe(false);
    expect(result.httpStatus).toBe(500);
    expect(result.errorMessage).toBe("HTTP 500");
  });

  it("blocks cloud metadata and loopback targets before issuing fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();

    const metadataRes = await executeHealthCheck(
      "http://169.254.169.254/latest/meta-data/",
      {
        ssrfOptions: { nodeEnv: "production", allowLocalTargetsEnv: "true" },
        dnsLookup: publicDnsLookup,
        fetchFn: fetchMock,
      }
    );
    expect(metadataRes.isUp).toBe(false);
    expect(metadataRes.blockedBySsrf).toBe(true);
    expect(metadataRes.errorMessage).toContain("SSRF_BLOCKED");

    const loopbackRes = await executeHealthCheck("http://127.0.0.1:4000/health", {
      ssrfOptions: { nodeEnv: "production", allowLocalTargetsEnv: "true" },
      dnsLookup: publicDnsLookup,
      fetchFn: fetchMock,
    });
    expect(loopbackRes.isUp).toBe(false);
    expect(loopbackRes.blockedBySsrf).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows localhost target only when NODE_ENV=development and ALLOW_LOCAL_TARGETS=true", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("ok", { status: 200 })
    );

    const result = await executeHealthCheck("http://127.0.0.1:3001/api/health", {
      ssrfOptions: { nodeEnv: "development", allowLocalTargetsEnv: "true" },
      dnsLookup: async () => [{ address: "127.0.0.1" }],
      fetchFn: fetchMock,
    });

    expect(result.isUp).toBe(true);
    expect(result.httpStatus).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("blocks HTTP redirects targeting cloud metadata or private IPs (anti-SSRF redirect bypass)", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/iam/" },
      })
    );

    const metadataRedirect = await executeHealthCheck(
      "https://api.example.com/health",
      {
        ssrfOptions: { nodeEnv: "production", allowLocalTargetsEnv: "false" },
        dnsLookup: publicDnsLookup,
        fetchFn: fetchMock,
      }
    );

    expect(metadataRedirect.isUp).toBe(false);
    expect(metadataRedirect.blockedBySsrf).toBe(true);
    expect(metadataRedirect.errorMessage).toContain("SSRF_REDIRECT_BLOCKED");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const fetchPrivateMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "https://10.0.0.15/internal" },
      })
    );

    const privateRedirect = await executeHealthCheck(
      "https://api.example.com/health",
      {
        ssrfOptions: { nodeEnv: "development", allowLocalTargetsEnv: "true" },
        dnsLookup: publicDnsLookup,
        fetchFn: fetchPrivateMock,
      }
    );

    expect(privateRedirect.isUp).toBe(false);
    expect(privateRedirect.blockedBySsrf).toBe(true);
    expect(privateRedirect.errorMessage).toContain("SSRF_REDIRECT_BLOCKED");
    expect(fetchPrivateMock).toHaveBeenCalledTimes(1);
  });

  it("follows a valid public HTTPS redirect safely after re-validating the destination", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 301,
          headers: { location: "https://status.example.com/healthz" },
        })
      )
      .mockResolvedValueOnce(new Response("healthy", { status: 200 }));

    const result = await executeHealthCheck("https://api.example.com/health", {
      ssrfOptions: { nodeEnv: "production" },
      dnsLookup: publicDnsLookup,
      fetchFn: fetchMock,
    });

    expect(result.isUp).toBe(true);
    expect(result.httpStatus).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("https://status.example.com/healthz");
  });

  it("aborts and reports timeout cleanly when target hangs past timeoutMs", async () => {
    const hangingFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });

    const result = await executeHealthCheck("https://api.example.com/slow", {
      timeoutMs: 40,
      ssrfOptions: { nodeEnv: "production" },
      dnsLookup: publicDnsLookup,
      fetchFn: hangingFetch,
    });

    expect(result.isUp).toBe(false);
    expect(result.httpStatus).toBeNull();
    expect(result.errorMessage).toContain("timed out after 40ms");
  });
});
