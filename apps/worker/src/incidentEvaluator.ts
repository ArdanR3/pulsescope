export const SERVICE_DOWN_FAILURE_THRESHOLD = 2;
export const SLOW_LATENCY_BREACH_THRESHOLD = 3;
export const ALERT_COOLDOWN_MS = 15 * 60 * 1000;

export type AlertRuleType = "SERVICE_DOWN" | "SLOW_LATENCY";

export interface OpenIncidentRecord {
  id: string;
  serviceId: string;
  ruleType: AlertRuleType;
  status: "OPEN";
  summary: string;
  openedAt: Date;
  lastNotifiedAt: Date;
}

export type EvaluationAction =
  | "NONE"
  | "OPEN_AND_NOTIFY"
  | "SUPPRESS_COOLDOWN"
  | "RENOTIFY_COOLDOWN"
  | "RESOLVE_AND_NOTIFY";

export interface IncidentEvaluationDecision {
  action: EvaluationAction;
  ruleType: AlertRuleType;
  consecutiveCount: number;
  summary?: string;
  notificationMessage?: string;
  downtimeMs?: number;
  downtimeFormatted?: string;
}

export interface ServiceDownEvaluationInput {
  serviceId: string;
  serviceName: string;
  isUp: boolean;
  httpStatus: number | null;
  errorMessage: string | null;
  openIncident: OpenIncidentRecord | null;
  now?: Date;
}

export interface SlowLatencyEvaluationInput {
  serviceId: string;
  serviceName: string;
  p95Ms: number | null;
  sampleCount: number;
  thresholdMs: number;
  openIncident: OpenIncidentRecord | null;
  now?: Date;
}

export interface IncidentEvaluatorOptions {
  downFailureThreshold?: number;
  slowLatencyBreachThreshold?: number;
  cooldownMs?: number;
}

export function formatDowntimeDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 && days === 0) parts.push(`${seconds}s`);

  return parts.join(" ");
}

export class IncidentEvaluator {
  private readonly downFailureThreshold: number;
  private readonly slowLatencyBreachThreshold: number;
  private readonly cooldownMs: number;
  private readonly consecutiveDownFailures = new Map<string, number>();
  private readonly consecutiveSlowBreaches = new Map<string, number>();

  constructor(options: IncidentEvaluatorOptions = {}) {
    this.downFailureThreshold =
      options.downFailureThreshold ?? SERVICE_DOWN_FAILURE_THRESHOLD;
    this.slowLatencyBreachThreshold =
      options.slowLatencyBreachThreshold ?? SLOW_LATENCY_BREACH_THRESHOLD;
    this.cooldownMs = options.cooldownMs ?? ALERT_COOLDOWN_MS;
  }

  public getConsecutiveDownFailures(serviceId: string): number {
    return this.consecutiveDownFailures.get(serviceId) ?? 0;
  }

  public getConsecutiveSlowBreaches(serviceId: string): number {
    return this.consecutiveSlowBreaches.get(serviceId) ?? 0;
  }

  public evaluateServiceDown(
    input: ServiceDownEvaluationInput
  ): IncidentEvaluationDecision {
    const now = input.now ?? new Date();

    if (input.isUp) {
      this.consecutiveDownFailures.set(input.serviceId, 0);

      if (!input.openIncident) {
        return {
          action: "NONE",
          ruleType: "SERVICE_DOWN",
          consecutiveCount: 0,
        };
      }

      const downtimeMs = Math.max(
        0,
        now.getTime() - input.openIncident.openedAt.getTime()
      );
      const downtimeFormatted = formatDowntimeDuration(downtimeMs);
      const statusLabel = input.httpStatus ? `HTTP ${input.httpStatus}` : "UP";
      const summary = `${input.serviceName} recovered (${statusLabel}) after ${downtimeFormatted} downtime.`;
      const notificationMessage =
        `[RESOLVED] ${input.serviceName} is back UP (${statusLabel}). Total downtime: ${downtimeFormatted}.`;

      return {
        action: "RESOLVE_AND_NOTIFY",
        ruleType: "SERVICE_DOWN",
        consecutiveCount: 0,
        summary,
        notificationMessage,
        downtimeMs,
        downtimeFormatted,
      };
    }

    const nextFailures = this.getConsecutiveDownFailures(input.serviceId) + 1;
    this.consecutiveDownFailures.set(input.serviceId, nextFailures);
    const reason =
      input.errorMessage ??
      (input.httpStatus ? `HTTP ${input.httpStatus}` : "Health check failed");

    if (input.openIncident) {
      const elapsedSinceNotify =
        now.getTime() - input.openIncident.lastNotifiedAt.getTime();
      if (elapsedSinceNotify < this.cooldownMs) {
        return {
          action: "SUPPRESS_COOLDOWN",
          ruleType: "SERVICE_DOWN",
          consecutiveCount: nextFailures,
        };
      }

      const ongoingMs = Math.max(
        0,
        now.getTime() - input.openIncident.openedAt.getTime()
      );
      const ongoingFormatted = formatDowntimeDuration(ongoingMs);
      const summary = `${input.serviceName} remains DOWN (${reason}) for ${ongoingFormatted}.`;
      const notificationMessage =
        `[REMINDER] ${input.serviceName} is still DOWN (${reason}). Ongoing downtime: ${ongoingFormatted}.`;

      return {
        action: "RENOTIFY_COOLDOWN",
        ruleType: "SERVICE_DOWN",
        consecutiveCount: nextFailures,
        summary,
        notificationMessage,
        downtimeMs: ongoingMs,
        downtimeFormatted: ongoingFormatted,
      };
    }

    if (nextFailures < this.downFailureThreshold) {
      return {
        action: "NONE",
        ruleType: "SERVICE_DOWN",
        consecutiveCount: nextFailures,
      };
    }

    const summary = `${input.serviceName} is DOWN after ${nextFailures} consecutive failed checks (${reason}).`;
    const notificationMessage =
      `[ALERT: SERVICE_DOWN] ${input.serviceName} failed ${nextFailures} consecutive health checks. Last error: ${reason}.`;

    return {
      action: "OPEN_AND_NOTIFY",
      ruleType: "SERVICE_DOWN",
      consecutiveCount: nextFailures,
      summary,
      notificationMessage,
    };
  }

  public evaluateSlowLatency(
    input: SlowLatencyEvaluationInput
  ): IncidentEvaluationDecision {
    const now = input.now ?? new Date();
    const hasSamples = input.sampleCount > 0 && input.p95Ms !== null;
    const isBreaching = hasSamples && (input.p95Ms as number) > input.thresholdMs;

    if (!isBreaching) {
      this.consecutiveSlowBreaches.set(input.serviceId, 0);

      if (!input.openIncident || !hasSamples) {
        return {
          action: "NONE",
          ruleType: "SLOW_LATENCY",
          consecutiveCount: 0,
        };
      }

      const roundedP95 = Math.round((input.p95Ms as number) * 100) / 100;
      const durationMs = Math.max(
        0,
        now.getTime() - input.openIncident.openedAt.getTime()
      );
      const durationFormatted = formatDowntimeDuration(durationMs);
      const summary =
        `${input.serviceName} p95 latency recovered to ${roundedP95}ms (threshold ${input.thresholdMs}ms) after ${durationFormatted}.`;
      const notificationMessage =
        `[RESOLVED: SLOW_LATENCY] ${input.serviceName} 5m p95 latency is back to ${roundedP95}ms (threshold ${input.thresholdMs}ms). Duration: ${durationFormatted}.`;

      return {
        action: "RESOLVE_AND_NOTIFY",
        ruleType: "SLOW_LATENCY",
        consecutiveCount: 0,
        summary,
        notificationMessage,
        downtimeMs: durationMs,
        downtimeFormatted: durationFormatted,
      };
    }

    const nextBreaches = this.getConsecutiveSlowBreaches(input.serviceId) + 1;
    this.consecutiveSlowBreaches.set(input.serviceId, nextBreaches);
    const roundedP95 = Math.round((input.p95Ms as number) * 100) / 100;

    if (input.openIncident) {
      const elapsedSinceNotify =
        now.getTime() - input.openIncident.lastNotifiedAt.getTime();
      if (elapsedSinceNotify < this.cooldownMs) {
        return {
          action: "SUPPRESS_COOLDOWN",
          ruleType: "SLOW_LATENCY",
          consecutiveCount: nextBreaches,
        };
      }

      const ongoingMs = Math.max(
        0,
        now.getTime() - input.openIncident.openedAt.getTime()
      );
      const ongoingFormatted = formatDowntimeDuration(ongoingMs);
      const summary =
        `${input.serviceName} 5m p95 latency remains high at ${roundedP95}ms (threshold ${input.thresholdMs}ms) for ${ongoingFormatted}.`;
      const notificationMessage =
        `[REMINDER: SLOW_LATENCY] ${input.serviceName} 5m p95 latency is still ${roundedP95}ms (> ${input.thresholdMs}ms). Duration: ${ongoingFormatted}.`;

      return {
        action: "RENOTIFY_COOLDOWN",
        ruleType: "SLOW_LATENCY",
        consecutiveCount: nextBreaches,
        summary,
        notificationMessage,
        downtimeMs: ongoingMs,
        downtimeFormatted: ongoingFormatted,
      };
    }

    if (nextBreaches < this.slowLatencyBreachThreshold) {
      return {
        action: "NONE",
        ruleType: "SLOW_LATENCY",
        consecutiveCount: nextBreaches,
      };
    }

    const summary =
      `${input.serviceName} 5m p95 latency exceeded ${input.thresholdMs}ms (${roundedP95}ms across ${input.sampleCount} requests) for ${nextBreaches} consecutive evaluations.`;
    const notificationMessage =
      `[ALERT: SLOW_LATENCY] ${input.serviceName} 5m p95 latency reached ${roundedP95}ms (threshold ${input.thresholdMs}ms) for ${nextBreaches} consecutive checks.`;

    return {
      action: "OPEN_AND_NOTIFY",
      ruleType: "SLOW_LATENCY",
      consecutiveCount: nextBreaches,
      summary,
      notificationMessage,
    };
  }
}
