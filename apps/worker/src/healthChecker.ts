import {
  validateMonitorTargetDns,
  type SsrfPolicyOptions,
} from "@pulsescope/shared";

export const DEFAULT_HEALTH_CHECK_TIMEOUT_MS = 5000;
export const DEFAULT_MAX_REDIRECTS = 3;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string }>>;

export interface HealthCheckOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  ssrfOptions?: SsrfPolicyOptions;
  dnsLookup?: DnsLookupFn;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

export interface HealthCheckResult {
  isUp: boolean;
  httpStatus: number | null;
  responseMs: number;
  errorMessage: string | null;
  blockedBySsrf: boolean;
  checkedAt: Date;
}

export function buildTargetHealthUrl(baseUrl: string, healthPath: string): string {
  const trimmedBase = baseUrl.trim().replace(/\/+$/, "");
  const trimmedPath = healthPath.trim();
  if (!trimmedPath) {
    return trimmedBase;
  }
  const normalizedPath = trimmedPath.startsWith("/") ? trimmedPath : `/${trimmedPath}`;
  return `${trimmedBase}${normalizedPath}`;
}

export async function executeHealthCheck(
  rawUrl: string,
  options: HealthCheckOptions = {}
): Promise<HealthCheckResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_HEALTH_CHECK_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const fetchFn = options.fetchFn ?? fetch;
  const nowFn = options.now ?? (() => new Date());
  const startedAt = performance.now();

  const initialValidation = await validateMonitorTargetDns(
    rawUrl,
    options.ssrfOptions,
    options.dnsLookup
  );

  if (!initialValidation.ok) {
    return {
      isUp: false,
      httpStatus: null,
      responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
      errorMessage: `SSRF_BLOCKED: ${initialValidation.reason}`,
      blockedBySsrf: true,
      checkedAt: nowFn(),
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  let currentUrl = initialValidation.url.toString();
  let redirectCount = 0;

  try {
    while (true) {
      const response = await fetchFn(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "PulseScope-HealthWorker/0.1",
          accept: "application/json, text/plain;q=0.9, */*;q=0.5",
        },
      });

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel?.().catch(() => {});

        if (!location) {
          return {
            isUp: false,
            httpStatus: response.status,
            responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
            errorMessage: `Redirect (${response.status}) missing Location header.`,
            blockedBySsrf: false,
            checkedAt: nowFn(),
          };
        }

        if (redirectCount >= maxRedirects) {
          return {
            isUp: false,
            httpStatus: response.status,
            responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
            errorMessage: `Too many redirects (max ${maxRedirects}).`,
            blockedBySsrf: false,
            checkedAt: nowFn(),
          };
        }

        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return {
            isUp: false,
            httpStatus: response.status,
            responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
            errorMessage: `SSRF_REDIRECT_BLOCKED: Invalid redirect Location URL.`,
            blockedBySsrf: true,
            checkedAt: nowFn(),
          };
        }

        const redirectValidation = await validateMonitorTargetDns(
          nextUrl,
          options.ssrfOptions,
          options.dnsLookup
        );

        if (!redirectValidation.ok) {
          return {
            isUp: false,
            httpStatus: response.status,
            responseMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100),
            errorMessage: `SSRF_REDIRECT_BLOCKED: ${redirectValidation.reason}`,
            blockedBySsrf: true,
            checkedAt: nowFn(),
          };
        }

        currentUrl = redirectValidation.url.toString();
        redirectCount += 1;
        continue;
      }

      await response.body?.cancel?.().catch(() => {});
      const isUp = response.status >= 200 && response.status < 300;
      const responseMs = Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100);

      return {
        isUp,
        httpStatus: response.status,
        responseMs,
        errorMessage: isUp ? null : `HTTP ${response.status}`,
        blockedBySsrf: false,
        checkedAt: nowFn(),
      };
    }
  } catch (error) {
    const responseMs = Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100);
    const isAbort =
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "TimeoutError");

    return {
      isUp: false,
      httpStatus: null,
      responseMs,
      errorMessage: isAbort
        ? `Health check timed out after ${timeoutMs}ms.`
        : error instanceof Error
          ? error.message
          : "Health check network failure.",
      blockedBySsrf: false,
      checkedAt: nowFn(),
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
