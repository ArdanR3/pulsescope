import { describe, expect, it } from "vitest";
import {
  hashApiKey,
  verifyApiKeyHash,
  validateMonitorTargetUrl,
  validateAlertWebhookUrl,
} from "@web/lib/security";

describe("API key SHA-256 constant-time verification", () => {
  it("matches valid key hash and rejects mismatched or missing hashes", () => {
    const rawKey = "ps_live_a1b2c3d4_0123456789abcdef0123456789abcdef0123456789abcdef";
    const digest = hashApiKey(rawKey);
    expect(digest).toHaveLength(64);
    expect(verifyApiKeyHash(rawKey, digest)).toBe(true);
    expect(verifyApiKeyHash(`${rawKey}x`, digest)).toBe(false);
    expect(verifyApiKeyHash(rawKey, null)).toBe(false);
    expect(verifyApiKeyHash(rawKey, "not-a-valid-hex")).toBe(false);
  });
});

describe("SSRF target URL validation", () => {
  it("blocks private IPs, loopback, link-local metadata, and non-HTTPS by default", () => {
    const prodOpts = { nodeEnv: "production", allowLocalTargetsEnv: "false" };
    const blocked = [
      "http://gitdaily-ai.vercel.app/api/health",
      "https://127.0.0.1/health",
      "https://localhost:5000/health",
      "https://10.0.0.5/health",
      "https://172.16.4.2/health",
      "https://192.168.1.10/health",
      "https://169.254.169.254/latest/meta-data/",
      "https://[::1]/health",
      "https://[::ffff:127.0.0.1]/health",
      "https://[::ffff:169.254.169.254]/health",
      "https://metadata.google.internal/computeMetadata/v1/",
      "https://user:pass@gitdaily-ai.vercel.app/api/health",
    ];
    for (const url of blocked) {
      expect(validateMonitorTargetUrl(url, prodOpts).ok, `Expected blocked: ${url}`).toBe(false);
    }
    expect(validateMonitorTargetUrl("https://gitdaily-ai.vercel.app/api/health", prodOpts).ok).toBe(true);
  });

  it("ignores ALLOW_LOCAL_TARGETS=true when NODE_ENV is production", () => {
    const prodWithFlag = { nodeEnv: "production", allowLocalTargetsEnv: "true" };
    expect(validateMonitorTargetUrl("http://127.0.0.1:5000/health", prodWithFlag).ok).toBe(false);
    expect(validateMonitorTargetUrl("http://localhost:5000/health", prodWithFlag).ok).toBe(false);
  });

  it("allows local loopback only when NODE_ENV=development and ALLOW_LOCAL_TARGETS=true, while still blocking metadata & LAN", () => {
    const devOverride = { nodeEnv: "development", allowLocalTargetsEnv: "true" };
    expect(validateMonitorTargetUrl("http://127.0.0.1:5000/api/health", devOverride).ok).toBe(true);
    expect(validateMonitorTargetUrl("http://localhost:5234/swagger", devOverride).ok).toBe(true);
    // Cloud metadata and private LAN remain blocked even in local dev override
    expect(validateMonitorTargetUrl("http://169.254.169.254/latest/meta-data/", devOverride).ok).toBe(false);
    expect(validateMonitorTargetUrl("http://10.0.0.8/admin", devOverride).ok).toBe(false);
    expect(validateMonitorTargetUrl("http://192.168.1.1/", devOverride).ok).toBe(false);
  });
});

describe("Alert webhook allowlist", () => {
  it("allows only official Discord and Telegram HTTPS webhook endpoints", () => {
    expect(validateAlertWebhookUrl("https://discord.com/api/webhooks/123456/secret-token").ok).toBe(true);
    expect(validateAlertWebhookUrl("https://discordapp.com/api/webhooks/123456/secret-token").ok).toBe(true);
    expect(validateAlertWebhookUrl("https://api.telegram.org/bot12345:ABC/sendMessage").ok).toBe(true);

    expect(validateAlertWebhookUrl("http://discord.com/api/webhooks/123/abc").ok).toBe(false);
    expect(validateAlertWebhookUrl("https://discord.com/channels/123").ok).toBe(false);
    expect(validateAlertWebhookUrl("https://evil.example.com/api/webhooks/123").ok).toBe(false);
    expect(validateAlertWebhookUrl("https://169.254.169.254/latest/meta-data").ok).toBe(false);
  });
});
