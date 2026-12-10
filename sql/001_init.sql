-- PulseScope Observability Schema (PostgreSQL 16 + optional TimescaleDB hypertable)
-- Idempotent migration: safe to run multiple times.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Registered API services monitored by PulseScope
CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  base_url TEXT NOT NULL,
  health_path TEXT NOT NULL DEFAULT '/api/health',
  api_key_prefix VARCHAR(24) NOT NULL UNIQUE,
  api_key_hash CHAR(64) NOT NULL,
  alert_webhook_url TEXT,
  check_interval_sec INTEGER NOT NULL DEFAULT 30 CHECK (check_interval_sec BETWEEN 10 AND 3600),
  latency_threshold_ms INTEGER NOT NULL DEFAULT 500 CHECK (latency_threshold_ms BETWEEN 50 AND 60000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Raw per-request telemetry events ingested in batches from SDK middleware
CREATE TABLE IF NOT EXISTS request_metrics (
  id BIGSERIAL NOT NULL,
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  method VARCHAR(10) NOT NULL,
  route_pattern TEXT NOT NULL,
  status_code SMALLINT NOT NULL CHECK (status_code BETWEEN 100 AND 599),
  latency_ms DOUBLE PRECISION NOT NULL CHECK (latency_ms >= 0 AND latency_ms <= 600000),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, recorded_at)
);

CREATE INDEX IF NOT EXISTS idx_request_metrics_service_recorded
  ON request_metrics (service_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_request_metrics_service_route_recorded
  ON request_metrics (service_id, route_pattern, recorded_at DESC);

-- 3. Scheduled external health check results written by apps/worker
CREATE TABLE IF NOT EXISTS health_checks (
  id BIGSERIAL PRIMARY KEY,
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  is_up BOOLEAN NOT NULL,
  http_status SMALLINT,
  response_ms DOUBLE PRECISION NOT NULL CHECK (response_ms >= 0),
  error_message TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_checks_service_checked
  ON health_checks (service_id, checked_at DESC);

-- 4. Incident state machine records (anti-spam cooldown + recovery tracking)
CREATE TABLE IF NOT EXISTS alert_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  rule_type VARCHAR(32) NOT NULL CHECK (rule_type IN ('SERVICE_DOWN', 'SLOW_LATENCY')),
  status VARCHAR(16) NOT NULL CHECK (status IN ('OPEN', 'RESOLVED')),
  summary TEXT NOT NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  last_notified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alert_incidents_service_status
  ON alert_incidents (service_id, status, opened_at DESC);

-- Enable TimescaleDB hypertable when the extension is available (falls back cleanly on standard PostgreSQL 16)
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS timescaledb;
  PERFORM create_hypertable('request_metrics', by_range('recorded_at'), if_not_exists => TRUE);
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'TimescaleDB extension not available; using standard PostgreSQL table for request_metrics.';
END $$;
