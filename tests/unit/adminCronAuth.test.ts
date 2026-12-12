import { describe, expect, it } from "vitest";
import {
  isAdminAuthRequired,
  timingSafeEqualSecret,
  verifyAdminToken,
  verifyCronSecret,
} from "../../apps/web/src/lib/adminAuth.js";

describe("adminAuth and cron guards", () => {
  it("compares equal and different secrets safely", () => {
    expect(timingSafeEqualSecret("secret-123", "secret-123")).toBe(true);
    expect(timingSafeEqualSecret("secret-123", "secret-124")).toBe(false);
    expect(timingSafeEqualSecret("short", "much-longer-secret")).toBe(false);
  });

  it("allows admin mutations when ADMIN_TOKEN is unset", () => {
    const req = new Request("https://pulsescope.example/api/services", { method: "POST" });
    expect(isAdminAuthRequired({})).toBe(false);
    expect(verifyAdminToken(req, {})).toEqual({ ok: true });
  });

  it("enforces x-admin-token or Bearer header when ADMIN_TOKEN is set", () => {
    const env = { ADMIN_TOKEN: "adm_super_secret" } as unknown as NodeJS.ProcessEnv;
    expect(isAdminAuthRequired(env)).toBe(true);

    const missing = new Request("https://pulsescope.example/api/services", { method: "POST" });
    expect(verifyAdminToken(missing, env).ok).toBe(false);

    const wrong = new Request("https://pulsescope.example/api/services", {
      method: "POST",
      headers: { "x-admin-token": "wrong" },
    });
    expect(verifyAdminToken(wrong, env).ok).toBe(false);

    const validHeader = new Request("https://pulsescope.example/api/services", {
      method: "POST",
      headers: { "x-admin-token": "adm_super_secret" },
    });
    expect(verifyAdminToken(validHeader, env)).toEqual({ ok: true });

    const validBearer = new Request("https://pulsescope.example/api/services", {
      method: "DELETE",
      headers: { authorization: "Bearer adm_super_secret" },
    });
    expect(verifyAdminToken(validBearer, env)).toEqual({ ok: true });
  });

  it("requires configured CRON_SECRET and valid Bearer token for /api/cron/check", () => {
    const reqNoHeader = new Request("https://pulsescope.example/api/cron/check");
    expect(verifyCronSecret(reqNoHeader, {} as NodeJS.ProcessEnv)).toMatchObject({
      ok: false,
      status: 503,
    });

    const env = { CRON_SECRET: "cron_secret_xyz" } as unknown as NodeJS.ProcessEnv;
    expect(verifyCronSecret(reqNoHeader, env)).toMatchObject({ ok: false, status: 401 });

    const badReq = new Request("https://pulsescope.example/api/cron/check", {
      headers: { authorization: "Bearer wrong_secret" },
    });
    expect(verifyCronSecret(badReq, env)).toMatchObject({ ok: false, status: 401 });

    const goodReq = new Request("https://pulsescope.example/api/cron/check", {
      headers: { authorization: "Bearer cron_secret_xyz" },
    });
    expect(verifyCronSecret(goodReq, env)).toEqual({ ok: true });
  });
});
