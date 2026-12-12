import type { SsrfPolicyOptions } from "@pulsescope/shared";
import {
  buildTargetHealthUrl,
  executeHealthCheck,
  type HealthCheckOptions,
  type HealthCheckResult,
} from "./healthChecker.js";
import {
  IncidentEvaluator,
  type IncidentEvaluationDecision,
  type OpenIncidentRecord,
} from "./incidentEvaluator.js";
import {
  sendAlertNotification,
  type NotificationResult,
  type NotifyOptions,
} from "./notifier.js";
import type {
  MonitoredServiceRecord,
  WorkerRepository,
} from "./repository.js";

export const DEFAULT_TICK_INTERVAL_MS = 5000;
export const DEFAULT_LATENCY_WINDOW_MINUTES = 5;

export interface WorkerLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

const defaultLogger: WorkerLogger = {
  info: (msg) => console.log(`[pulsescope-worker] ${msg}`),
  warn: (msg) => console.warn(`[pulsescope-worker] ${msg}`),
  error: (msg) => console.error(`[pulsescope-worker] ${msg}`),
};

export interface PulseScopeWorkerOptions {
  repository: WorkerRepository;
  evaluator?: IncidentEvaluator;
  tickIntervalMs?: number;
  latencyWindowMinutes?: number;
  ssrfOptions?: SsrfPolicyOptions;
  healthCheckFn?: (
    url: string,
    options?: HealthCheckOptions
  ) => Promise<HealthCheckResult>;
  notifyFn?: (
    webhookUrl: string,
    message: string,
    options?: NotifyOptions
  ) => Promise<NotificationResult>;
  logger?: WorkerLogger;
}

export class PulseScopeWorker {
  private readonly repository: WorkerRepository;
  private readonly evaluator: IncidentEvaluator;
  private readonly tickIntervalMs: number;
  private readonly latencyWindowMinutes: number;
  private readonly ssrfOptions?: SsrfPolicyOptions;
  private readonly healthCheckFn: (
    url: string,
    options?: HealthCheckOptions
  ) => Promise<HealthCheckResult>;
  private readonly notifyFn: (
    webhookUrl: string,
    message: string,
    options?: NotifyOptions
  ) => Promise<NotificationResult>;
  private readonly logger: WorkerLogger;

  private readonly lastRunAtMs = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;
  private inFlightTick: Promise<void> | null = null;
  private stopped = false;

  constructor(options: PulseScopeWorkerOptions) {
    this.repository = options.repository;
    this.evaluator = options.evaluator ?? new IncidentEvaluator();
    this.tickIntervalMs = options.tickIntervalMs ?? DEFAULT_TICK_INTERVAL_MS;
    this.latencyWindowMinutes =
      options.latencyWindowMinutes ?? DEFAULT_LATENCY_WINDOW_MINUTES;
    this.ssrfOptions = options.ssrfOptions;
    this.healthCheckFn = options.healthCheckFn ?? executeHealthCheck;
    this.notifyFn = options.notifyFn ?? sendAlertNotification;
    this.logger = options.logger ?? defaultLogger;
  }

  public start(): void {
    if (this.timer) return;
    this.stopped = false;
    void this.tickOnce();
    this.timer = setInterval(() => {
      if (!this.stopped) {
        void this.tickOnce();
      }
    }, this.tickIntervalMs);
    this.logger.info(
      `Scheduler started (poll cadence ${this.tickIntervalMs}ms, respects per-service check_interval_sec).`
    );
  }

  public async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.inFlightTick) {
      await this.inFlightTick;
    }
    this.logger.info("Scheduler stopped cleanly.");
  }

  public async tickOnce(now: Date = new Date()): Promise<void> {
    if (this.inFlightTick) {
      return this.inFlightTick;
    }

    const run = this.executeTick(now).finally(() => {
      this.inFlightTick = null;
    });
    this.inFlightTick = run;
    return run;
  }

  public async runCronTick(now: Date = new Date()): Promise<{
    checkedCount: number;
    services: Array<{
      id: string;
      name: string;
      isUp: boolean;
      httpStatus: number | null;
      responseMs: number;
      downAction: string;
      slowAction: string;
    }>;
  }> {
    const services = await this.repository.listMonitoredServices();
    const results: Array<{
      id: string;
      name: string;
      isUp: boolean;
      httpStatus: number | null;
      responseMs: number;
      downAction: string;
      slowAction: string;
    }> = [];

    for (const service of services) {
      const outcome = await this.checkSingleService(service, now);
      if (outcome) {
        results.push(outcome);
      }
    }

    return {
      checkedCount: results.length,
      services: results,
    };
  }

  private async executeTick(now: Date): Promise<void> {
    let services: MonitoredServiceRecord[];
    try {
      services = await this.repository.listMonitoredServices();
    } catch (error) {
      this.logger.error(
        `Failed to load services: ${error instanceof Error ? error.message : String(error)}`
      );
      return;
    }

    const nowMs = now.getTime();
    for (const service of services) {
      if (this.stopped) break;

      const intervalMs = Math.max(10, service.checkIntervalSec || 30) * 1000;
      const lastRun = this.lastRunAtMs.get(service.id);
      if (lastRun !== undefined && nowMs - lastRun < intervalMs) {
        continue;
      }

      this.lastRunAtMs.set(service.id, nowMs);
      await this.checkSingleService(service, now);
    }
  }

  private async checkSingleService(
    service: MonitoredServiceRecord,
    now: Date
  ): Promise<{
    id: string;
    name: string;
    isUp: boolean;
    httpStatus: number | null;
    responseMs: number;
    downAction: string;
    slowAction: string;
  } | null> {
    try {
      const targetUrl = buildTargetHealthUrl(service.baseUrl, service.healthPath);
      const checkResult = await this.healthCheckFn(targetUrl, {
        ssrfOptions: this.ssrfOptions,
        now: () => now,
      });

      await this.repository.insertHealthCheck({
        serviceId: service.id,
        isUp: checkResult.isUp,
        httpStatus: checkResult.httpStatus,
        responseMs: checkResult.responseMs,
        errorMessage: checkResult.errorMessage,
        checkedAt: checkResult.checkedAt,
      });

      const openDownIncident = await this.repository.findOpenIncident(
        service.id,
        "SERVICE_DOWN"
      );
      const downDecision = this.evaluator.evaluateServiceDown({
        serviceId: service.id,
        serviceName: service.name,
        isUp: checkResult.isUp,
        httpStatus: checkResult.httpStatus,
        errorMessage: checkResult.errorMessage,
        openIncident: openDownIncident,
        now,
      });
      await this.applyIncidentDecision(service, openDownIncident, downDecision, now);

      const latencySnapshot = await this.repository.queryRecentP95(
        service.id,
        this.latencyWindowMinutes
      );
      const openSlowIncident = await this.repository.findOpenIncident(
        service.id,
        "SLOW_LATENCY"
      );
      const slowDecision = this.evaluator.evaluateSlowLatency({
        serviceId: service.id,
        serviceName: service.name,
        p95Ms: latencySnapshot.p95Ms,
        sampleCount: latencySnapshot.sampleCount,
        thresholdMs: service.latencyThresholdMs,
        openIncident: openSlowIncident,
        now,
      });
      await this.applyIncidentDecision(service, openSlowIncident, slowDecision, now);

      return {
        id: service.id,
        name: service.name,
        isUp: checkResult.isUp,
        httpStatus: checkResult.httpStatus,
        responseMs: checkResult.responseMs,
        downAction: downDecision.action,
        slowAction: slowDecision.action,
      };
    } catch (error) {
      this.logger.error(
        `Error evaluating service ${service.name}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return null;
    }
  }

  private async applyIncidentDecision(
    service: MonitoredServiceRecord,
    openIncident: OpenIncidentRecord | null,
    decision: IncidentEvaluationDecision,
    now: Date
  ): Promise<void> {
    if (decision.action === "NONE" || decision.action === "SUPPRESS_COOLDOWN") {
      return;
    }

    if (decision.action === "OPEN_AND_NOTIFY") {
      await this.repository.openIncident({
        serviceId: service.id,
        ruleType: decision.ruleType,
        summary: decision.summary ?? `${service.name} ${decision.ruleType}`,
        openedAt: now,
        lastNotifiedAt: now,
      });
      await this.dispatchAlert(service, decision.notificationMessage);
      return;
    }

    if (decision.action === "RENOTIFY_COOLDOWN" && openIncident) {
      await this.repository.touchIncidentNotified(openIncident.id, now);
      await this.dispatchAlert(service, decision.notificationMessage);
      return;
    }

    if (decision.action === "RESOLVE_AND_NOTIFY" && openIncident) {
      await this.repository.resolveIncident(
        openIncident.id,
        now,
        decision.summary ?? `${service.name} ${decision.ruleType} resolved`
      );
      await this.dispatchAlert(service, decision.notificationMessage);
    }
  }

  private async dispatchAlert(
    service: MonitoredServiceRecord,
    message: string | undefined
  ): Promise<void> {
    if (!service.alertWebhookUrl || !message) {
      return;
    }

    const result = await this.notifyFn(service.alertWebhookUrl, message);
    if (!result.ok) {
      this.logger.warn(
        `Alert notification failed for ${service.name}: ${result.error ?? "unknown error"}`
      );
    }
  }
}
