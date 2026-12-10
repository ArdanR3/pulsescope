import type { QueryResult, QueryResultRow } from "pg";
import type { AlertRuleType, OpenIncidentRecord } from "./incidentEvaluator.js";

export interface Queryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[]
  ): Promise<QueryResult<T>>;
}

export interface MonitoredServiceRecord {
  id: string;
  name: string;
  baseUrl: string;
  healthPath: string;
  alertWebhookUrl: string | null;
  checkIntervalSec: number;
  latencyThresholdMs: number;
}

export interface InsertHealthCheckInput {
  serviceId: string;
  isUp: boolean;
  httpStatus: number | null;
  responseMs: number;
  errorMessage: string | null;
  checkedAt: Date;
}

export interface OpenIncidentInput {
  serviceId: string;
  ruleType: AlertRuleType;
  summary: string;
  openedAt: Date;
  lastNotifiedAt: Date;
}

export interface RecentLatencySnapshot {
  sampleCount: number;
  p95Ms: number | null;
}

export interface WorkerRepository {
  listMonitoredServices(): Promise<MonitoredServiceRecord[]>;
  insertHealthCheck(input: InsertHealthCheckInput): Promise<void>;
  findOpenIncident(
    serviceId: string,
    ruleType: AlertRuleType
  ): Promise<OpenIncidentRecord | null>;
  openIncident(input: OpenIncidentInput): Promise<OpenIncidentRecord>;
  touchIncidentNotified(incidentId: string, notifiedAt: Date): Promise<void>;
  resolveIncident(
    incidentId: string,
    resolvedAt: Date,
    summary: string
  ): Promise<void>;
  queryRecentP95(
    serviceId: string,
    windowMinutes?: number
  ): Promise<RecentLatencySnapshot>;
}

interface ServiceRow {
  id: string;
  name: string;
  base_url: string;
  health_path: string;
  alert_webhook_url: string | null;
  check_interval_sec: number;
  latency_threshold_ms: number;
}

interface IncidentRow {
  id: string;
  service_id: string;
  rule_type: AlertRuleType;
  status: "OPEN";
  summary: string;
  opened_at: Date | string;
  last_notified_at: Date | string;
}

interface LatencySnapshotRow {
  sample_count: number;
  p95_ms: number | null;
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export class PgWorkerRepository implements WorkerRepository {
  constructor(private readonly db: Queryable) {}

  public async listMonitoredServices(): Promise<MonitoredServiceRecord[]> {
    const result = await this.db.query<ServiceRow>(
      `SELECT
         id,
         name,
         base_url,
         health_path,
         alert_webhook_url,
         check_interval_sec,
         latency_threshold_ms
       FROM services
       ORDER BY created_at ASC`
    );

    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      baseUrl: row.base_url,
      healthPath: row.health_path,
      alertWebhookUrl: row.alert_webhook_url,
      checkIntervalSec: Number(row.check_interval_sec),
      latencyThresholdMs: Number(row.latency_threshold_ms),
    }));
  }

  public async insertHealthCheck(input: InsertHealthCheckInput): Promise<void> {
    await this.db.query(
      `INSERT INTO health_checks (
         service_id,
         is_up,
         http_status,
         response_ms,
         error_message,
         checked_at
       )
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        input.serviceId,
        input.isUp,
        input.httpStatus,
        input.responseMs,
        input.errorMessage,
        input.checkedAt,
      ]
    );
  }

  public async findOpenIncident(
    serviceId: string,
    ruleType: AlertRuleType
  ): Promise<OpenIncidentRecord | null> {
    const result = await this.db.query<IncidentRow>(
      `SELECT
         id,
         service_id,
         rule_type,
         status,
         summary,
         opened_at,
         last_notified_at
       FROM alert_incidents
       WHERE service_id = $1
         AND rule_type = $2
         AND status = 'OPEN'
       ORDER BY opened_at DESC
       LIMIT 1`,
      [serviceId, ruleType]
    );

    const row = result.rows[0];
    if (!row) return null;

    return {
      id: row.id,
      serviceId: row.service_id,
      ruleType: row.rule_type,
      status: row.status,
      summary: row.summary,
      openedAt: toDate(row.opened_at),
      lastNotifiedAt: toDate(row.last_notified_at),
    };
  }

  public async openIncident(input: OpenIncidentInput): Promise<OpenIncidentRecord> {
    const result = await this.db.query<IncidentRow>(
      `INSERT INTO alert_incidents (
         service_id,
         rule_type,
         status,
         summary,
         opened_at,
         last_notified_at
       )
       VALUES ($1, $2, 'OPEN', $3, $4, $5)
       RETURNING id, service_id, rule_type, status, summary, opened_at, last_notified_at`,
      [
        input.serviceId,
        input.ruleType,
        input.summary,
        input.openedAt,
        input.lastNotifiedAt,
      ]
    );

    const row = result.rows[0]!;
    return {
      id: row.id,
      serviceId: row.service_id,
      ruleType: row.rule_type,
      status: row.status,
      summary: row.summary,
      openedAt: toDate(row.opened_at),
      lastNotifiedAt: toDate(row.last_notified_at),
    };
  }

  public async touchIncidentNotified(
    incidentId: string,
    notifiedAt: Date
  ): Promise<void> {
    await this.db.query(
      `UPDATE alert_incidents
       SET last_notified_at = $2
       WHERE id = $1`,
      [incidentId, notifiedAt]
    );
  }

  public async resolveIncident(
    incidentId: string,
    resolvedAt: Date,
    summary: string
  ): Promise<void> {
    await this.db.query(
      `UPDATE alert_incidents
       SET status = 'RESOLVED',
           resolved_at = $2,
           summary = $3,
           last_notified_at = $2
       WHERE id = $1`,
      [incidentId, resolvedAt, summary]
    );
  }

  public async queryRecentP95(
    serviceId: string,
    windowMinutes = 5
  ): Promise<RecentLatencySnapshot> {
    const result = await this.db.query<LatencySnapshotRow>(
      `SELECT
         COUNT(*)::int AS sample_count,
         percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95_ms
       FROM request_metrics
       WHERE service_id = $1
         AND recorded_at >= NOW() - ($2 * INTERVAL '1 minute')`,
      [serviceId, windowMinutes]
    );

    const row = result.rows[0];
    return {
      sampleCount: Number(row?.sample_count ?? 0),
      p95Ms: row?.p95_ms === null || row?.p95_ms === undefined ? null : Number(row.p95_ms),
    };
  }
}
