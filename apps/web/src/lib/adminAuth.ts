import crypto from "node:crypto";

export function timingSafeEqualSecret(provided: string, expected: string): boolean {
  const providedDigest = crypto.createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

export function isAdminAuthRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.ADMIN_TOKEN && env.ADMIN_TOKEN.trim().length > 0);
}

function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match?.[1] ? match[1].trim() : null;
}

export function verifyAdminToken(
  request: Request,
  env: NodeJS.ProcessEnv = process.env
): { ok: true } | { ok: false; status: 401; error: string } {
  const expected = env.ADMIN_TOKEN?.trim();
  if (!expected) {
    return { ok: true };
  }

  const provided =
    request.headers.get("x-admin-token")?.trim() || extractBearerToken(request);

  if (!provided || !timingSafeEqualSecret(provided, expected)) {
    return {
      ok: false,
      status: 401,
      error: "Admin token tidak valid atau belum disertakan pada header x-admin-token.",
    };
  }

  return { ok: true };
}

export function verifyCronSecret(
  request: Request,
  env: NodeJS.ProcessEnv = process.env
): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const expected = env.CRON_SECRET?.trim();
  if (!expected) {
    return {
      ok: false,
      status: 503,
      error: "CRON_SECRET belum dikonfigurasi di server.",
    };
  }

  const provided = extractBearerToken(request);
  if (!provided || !timingSafeEqualSecret(provided, expected)) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized",
    };
  }

  return { ok: true };
}
