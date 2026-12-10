import { validateAlertWebhookUrl } from "@pulsescope/shared";

export const DEFAULT_NOTIFY_TIMEOUT_MS = 5000;

export type WebhookProvider = "discord" | "telegram";

export interface NotifyOptions {
  timeoutMs?: number;
  telegramChatId?: string;
  fetchFn?: typeof fetch;
}

export interface NotificationResult {
  ok: boolean;
  provider: WebhookProvider | null;
  httpStatus?: number;
  blockedByAllowlist: boolean;
  error?: string;
}

export async function sendAlertNotification(
  webhookUrl: string,
  message: string,
  options: NotifyOptions = {}
): Promise<NotificationResult> {
  const validation = validateAlertWebhookUrl(webhookUrl);
  if (!validation.ok) {
    return {
      ok: false,
      provider: null,
      blockedByAllowlist: true,
      error: validation.reason,
    };
  }

  const parsedUrl = validation.url;
  const host = parsedUrl.hostname.toLowerCase();
  const provider: WebhookProvider =
    host === "api.telegram.org" ? "telegram" : "discord";

  let endpointUrl = parsedUrl.toString();
  let bodyPayload: Record<string, string>;

  if (provider === "discord") {
    bodyPayload = {
      username: "PulseScope Alerts",
      content: message.slice(0, 1950),
    };
  } else {
    const chatId =
      parsedUrl.searchParams.get("chat_id")?.trim() ||
      options.telegramChatId?.trim() ||
      process.env.TELEGRAM_CHAT_ID?.trim();

    if (!chatId) {
      return {
        ok: false,
        provider: "telegram",
        blockedByAllowlist: false,
        error: "Telegram chat_id is required via webhook query param or TELEGRAM_CHAT_ID.",
      };
    }

    const cleanTelegramUrl = new URL(parsedUrl.origin + parsedUrl.pathname);
    endpointUrl = cleanTelegramUrl.toString();
    bodyPayload = {
      chat_id: chatId,
      text: message.slice(0, 4000),
    };
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_NOTIFY_TIMEOUT_MS;
  const fetchFn = options.fetchFn ?? fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchFn(endpointUrl, {
      method: "POST",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        "user-agent": "PulseScope-HealthWorker/0.1",
      },
      body: JSON.stringify(bodyPayload),
    });

    await response.body?.cancel?.().catch(() => {});

    if (response.status >= 200 && response.status < 300) {
      return {
        ok: true,
        provider,
        httpStatus: response.status,
        blockedByAllowlist: false,
      };
    }

    return {
      ok: false,
      provider,
      httpStatus: response.status,
      blockedByAllowlist: false,
      error: `Webhook endpoint returned HTTP ${response.status}.`,
    };
  } catch (error) {
    const isAbort =
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "TimeoutError");

    return {
      ok: false,
      provider,
      blockedByAllowlist: false,
      error: isAbort
        ? `Webhook delivery timed out after ${timeoutMs}ms.`
        : error instanceof Error
          ? error.message
          : "Webhook delivery network error.",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
