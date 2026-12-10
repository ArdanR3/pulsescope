import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";

const DUMMY_SHA256 = crypto.createHash("sha256").update("pulsescope_dummy_key").digest();
const HEX_64_RE = /^[0-9a-f]{64}$/i;

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey, "utf8").digest("hex");
}

export function extractApiKeyPrefix(rawKey: string): string {
  return rawKey.trim().slice(0, 16);
}

/**
 * Constant-time SHA-256 verification for x-api-key headers.
 * Always executes crypto.timingSafeEqual on 32-byte buffers even on lookup misses.
 */
export function verifyApiKeyHash(rawKey: string, storedHashHex: string | null | undefined): boolean {
  const incomingDigest = crypto.createHash("sha256").update(rawKey, "utf8").digest();
  if (!storedHashHex || !HEX_64_RE.test(storedHashHex)) {
    crypto.timingSafeEqual(incomingDigest, DUMMY_SHA256);
    return false;
  }
  const storedDigest = Buffer.from(storedHashHex, "hex");
  if (storedDigest.length !== incomingDigest.length) {
    crypto.timingSafeEqual(incomingDigest, DUMMY_SHA256);
    return false;
  }
  return crypto.timingSafeEqual(incomingDigest, storedDigest);
}

export interface SsrfPolicyOptions {
  nodeEnv?: string;
  allowLocalTargetsEnv?: string;
}

export function isLocalTargetsAllowed(options?: SsrfPolicyOptions): boolean {
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV;
  const flag = options?.allowLocalTargetsEnv ?? process.env.ALLOW_LOCAL_TARGETS;
  return nodeEnv === "development" && flag === "true";
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

function inCidr(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const base = ipv4ToInt(baseIp);
  if (base === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (base & mask);
}

function extractMappedIpv4(ip: string): string | null {
  const lower = ip.toLowerCase();
  if (!lower.startsWith("::ffff:")) return null;
  const rest = lower.slice(7);
  if (net.isIPv4(rest)) return rest;
  // Hex form like ::ffff:7f00:1
  const hexParts = rest.split(":");
  if (hexParts.length === 2 && /^[0-9a-f]{1,4}$/.test(hexParts[0]!) && /^[0-9a-f]{1,4}$/.test(hexParts[1]!)) {
    const hi = parseInt(hexParts[0]!, 16);
    const lo = parseInt(hexParts[1]!, 16);
    return `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
  }
  return null;
}

export function isMetadataIp(ip: string): boolean {
  const mapped = extractMappedIpv4(ip);
  const candidate = mapped ?? ip;
  const v4 = ipv4ToInt(candidate);
  if (v4 !== null) {
    // Link-local 169.254.0.0/16 (includes AWS/GCP/Azure metadata 169.254.169.254)
    return inCidr(v4, "169.254.0.0", 16);
  }
  const lower = ip.toLowerCase();
  return lower.startsWith("fe80:") || lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb");
}

export function isLoopbackIp(ip: string): boolean {
  const mapped = extractMappedIpv4(ip);
  const candidate = mapped ?? ip;
  const v4 = ipv4ToInt(candidate);
  if (v4 !== null) {
    return inCidr(v4, "127.0.0.0", 8);
  }
  const lower = ip.toLowerCase();
  return lower === "::1" || lower === "0:0:0:0:0:0:0:1";
}

export function isBlockedIp(ip: string, allowLocalLoopback: boolean): boolean {
  if (isMetadataIp(ip)) return true; // Never allow link-local / cloud metadata even in local dev
  if (isLoopbackIp(ip)) return !allowLocalLoopback;

  const mapped = extractMappedIpv4(ip);
  const candidate = mapped ?? ip;
  const v4 = ipv4ToInt(candidate);
  if (v4 !== null) {
    return (
      inCidr(v4, "0.0.0.0", 8) ||
      inCidr(v4, "10.0.0.0", 8) ||
      inCidr(v4, "100.64.0.0", 10) ||
      inCidr(v4, "172.16.0.0", 12) ||
      inCidr(v4, "192.0.0.0", 24) ||
      inCidr(v4, "192.168.0.0", 16) ||
      inCidr(v4, "198.18.0.0", 15) ||
      inCidr(v4, "224.0.0.0", 4) ||
      inCidr(v4, "240.0.0.0", 4)
    );
  }

  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "0:0:0:0:0:0:0:0") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // IPv6 ULA fc00::/7
  if (lower.startsWith("ff")) return true; // IPv6 multicast
  return false;
}

export type UrlValidationResult =
  | { ok: true; url: URL }
  | { ok: false; reason: string };

/**
 * Validates monitored service URLs against SSRF rules.
 * Blocks private networks, loopback, link-local metadata (169.254.169.254), and non-HTTPS schemes by default.
 * Allows localhost/loopback HTTP(S) only when NODE_ENV=development AND ALLOW_LOCAL_TARGETS=true.
 */
export function validateMonitorTargetUrl(
  rawUrl: string,
  options?: SsrfPolicyOptions
): UrlValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Invalid URL format." };
  }

  const allowLocal = isLocalTargetsAllowed(options);

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Embedded credentials in URL are forbidden." };
  }

  if (parsed.protocol !== "https:" && !(allowLocal && parsed.protocol === "http:")) {
    return {
      ok: false,
      reason: allowLocal
        ? "Only http:// or https:// URLs are allowed."
        : "Only https:// URLs are allowed outside local development override.",
    };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) {
    return { ok: false, reason: "URL hostname is empty." };
  }

  if (host === "metadata.google.internal" || host === "metadata") {
    return { ok: false, reason: "Cloud metadata hostnames are blocked." };
  }

  const isLocalHostName = host === "localhost" || host.endsWith(".localhost");
  if (isLocalHostName) {
    if (!allowLocal) {
      return { ok: false, reason: "Localhost targets are blocked unless ALLOW_LOCAL_TARGETS=true in development." };
    }
    return { ok: true, url: parsed };
  }

  if (host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, reason: "Internal network hostnames are blocked." };
  }

  if (net.isIP(host) !== 0) {
    if (isBlockedIp(host, allowLocal)) {
      return { ok: false, reason: `Target IP address ${host} is blocked by SSRF policy.` };
    }
  }

  return { ok: true, url: parsed };
}

/**
 * Resolves DNS for a validated monitor URL and rejects domains resolving to blocked IPs (prevents DNS rebinding).
 */
export async function validateMonitorTargetDns(
  rawUrl: string,
  options?: SsrfPolicyOptions
): Promise<UrlValidationResult> {
  const staticCheck = validateMonitorTargetUrl(rawUrl, options);
  if (!staticCheck.ok) return staticCheck;

  const allowLocal = isLocalTargetsAllowed(options);
  const host = staticCheck.url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (net.isIP(host) !== 0) {
    return staticCheck;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) {
      return { ok: false, reason: "Target hostname did not resolve to any IP address." };
    }
    for (const rec of records) {
      if (isBlockedIp(rec.address, allowLocal)) {
        return {
          ok: false,
          reason: `Resolved IP ${rec.address} for ${host} is blocked by SSRF policy.`,
        };
      }
    }
    return staticCheck;
  } catch {
    return { ok: false, reason: `DNS resolution failed for ${host}.` };
  }
}

const ALLOWED_DISCORD_HOSTS = new Set(["discord.com", "discordapp.com"]);

/**
 * Restricts alert webhooks strictly to official Discord and Telegram HTTPS endpoints.
 */
export function validateAlertWebhookUrl(rawUrl: string): UrlValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Invalid webhook URL format." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Alert webhooks must use https://." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Embedded credentials in webhook URL are forbidden." };
  }

  const host = parsed.hostname.toLowerCase();
  if (ALLOWED_DISCORD_HOSTS.has(host)) {
    if (!parsed.pathname.startsWith("/api/webhooks/")) {
      return { ok: false, reason: "Discord webhook path must start with /api/webhooks/." };
    }
    return { ok: true, url: parsed };
  }

  if (host === "api.telegram.org") {
    if (!parsed.pathname.startsWith("/bot")) {
      return { ok: false, reason: "Telegram webhook path must start with /bot." };
    }
    return { ok: true, url: parsed };
  }

  return {
    ok: false,
    reason: "Only official Discord (discord.com) and Telegram (api.telegram.org) webhook URLs are allowed.",
  };
}
