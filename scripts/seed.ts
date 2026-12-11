import crypto from "node:crypto";
import { createScriptPool } from "./db.js";

function generateApiKey(): { rawKey: string; prefix: string; hash: string } {
  const envKey = process.env.SEED_DEMO_API_KEY?.trim();
  const rawKey =
    envKey && envKey.length >= 24
      ? envKey
      : `ps_live_${crypto.randomBytes(4).toString("hex")}_${crypto.randomBytes(24).toString("hex")}`;
  const prefix = rawKey.slice(0, 16);
  const hash = crypto.createHash("sha256").update(rawKey, "utf8").digest("hex");
  return { rawKey, prefix, hash };
}

interface MetricSample {
  method: string;
  route: string;
  status: number;
  latency: number;
  recordedAt: string;
}

function buildRealisticGitDailySamples(nowMs: number): MetricSample[] {
  const samples: MetricSample[] = [];
  // 12 buckets spanning the last 60 minutes (every 5 minutes) with realistic diurnal wave
  const bucketWaves = [1.0, 0.92, 1.05, 0.96, 1.08, 1.16, 0.94, 1.04, 1.24, 1.28, 1.02, 1.12];
  const bucketVolumeScale = [26, 24, 28, 25, 31, 30, 27, 29, 38, 40, 32, 34];

  for (let b = 0; b < 12; b += 1) {
    const minutesAgo = (11 - b) * 5 + 2;
    const wave = bucketWaves[b]!;
    const vol = bucketVolumeScale[b]!;
    const bucketCenterMs = nowMs - minutesAgo * 60_000;

    // 1. GET /api/repos/:id/commits (~55% traffic, fast 16-52 ms)
    const commitsCount = Math.round(vol * 0.54);
    for (let i = 0; i < commitsCount; i += 1) {
      const frac = i / Math.max(1, commitsCount - 1);
      const latency = Math.round((16 + frac * 28 * wave + (i % 3) * 2.4) * 100) / 100;
      samples.push({
        method: "GET",
        route: "/api/repos/:id/commits",
        status: 200,
        latency,
        recordedAt: new Date(bucketCenterMs - (i % 4) * 18_000).toISOString(),
      });
    }

    // 2. GET /api/repos (~24% traffic, p50 ~48 ms, p95 ~260-355 ms, p99 ~395 ms)
    const reposCount = Math.round(vol * 0.25);
    for (let i = 0; i < reposCount; i += 1) {
      const isTail = i === reposCount - 1;
      const isMid = i === reposCount - 2;
      const base = isTail ? 345 * wave : isMid ? 145 * wave : 34 + (i % 5) * 6.5;
      const status = i === 0 && b % 4 === 0 ? 304 : 200;
      samples.push({
        method: "GET",
        route: "/api/repos",
        status,
        latency: Math.round(base * 100) / 100,
        recordedAt: new Date(bucketCenterMs - (i % 5) * 20_000).toISOString(),
      });
    }

    // 3. POST /api/auth/login (~11% traffic, very snappy 9-24 ms)
    const authCount = Math.max(3, Math.round(vol * 0.11));
    for (let i = 0; i < authCount; i += 1) {
      const latency = Math.round((9.5 + (i % 4) * 3.1 * wave) * 100) / 100;
      samples.push({
        method: "POST",
        route: "/api/auth/login",
        status: 200,
        latency,
        recordedAt: new Date(bucketCenterMs - i * 24_000).toISOString(),
      });
    }

    // 4. POST /api/repos/:id/sync (~10% traffic, heavier git sync up to ~560-610 ms on p99)
    const syncCount = Math.max(2, Math.round(vol * 0.10));
    for (let i = 0; i < syncCount; i += 1) {
      const isP99 = i === syncCount - 1 && b % 2 === 1;
      const isHeavy = i === syncCount - 1 && b % 2 === 0;
      const latency = isP99
        ? Math.round(525 * wave * 100) / 100
        : isHeavy
          ? Math.round(415 * wave * 100) / 100
          : Math.round((64 + i * 18) * wave * 100) / 100;
      const status = i === 0 && b % 3 === 0 ? 202 : 200;
      samples.push({
        method: "POST",
        route: "/api/repos/:id/sync",
        status,
        latency,
        recordedAt: new Date(bucketCenterMs - i * 31_000).toISOString(),
      });
    }
  }

  return samples;
}

async function main(): Promise<void> {
  const pool = createScriptPool();
  try {
    // Ensure legacy placeholder services are removed so only GitDaily AI is seeded
    await pool.query("DELETE FROM services WHERE name ILIKE '%JAMPLUS%'");

    const serviceName = "GitDaily AI";
    const existing = await pool.query<{ id: string; api_key_prefix: string }>(
      "SELECT id, api_key_prefix FROM services WHERE name = $1 LIMIT 1",
      [serviceName]
    );

    let serviceId: string;
    if (existing.rows.length > 0 && existing.rows[0]) {
      serviceId = existing.rows[0].id;
      console.log(
        `Seed service already exists: ${serviceName} (id=${serviceId}, prefix=${existing.rows[0].api_key_prefix})`
      );
    } else {
      const { rawKey, prefix, hash } = generateApiKey();
      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO services (name, base_url, health_path, api_key_prefix, api_key_hash, check_interval_sec, latency_threshold_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [serviceName, "https://gitdaily-ai.vercel.app", "/api/health", prefix, hash, 30, 500]
      );
      serviceId = inserted.rows[0]!.id;
      console.log(`Seeded service: ${serviceName} (id=${serviceId})`);
      console.log(`DEMO_API_KEY (shown once, store securely): ${rawKey}`);
    }

    const nowMs = Date.now();

    // Seed realistic 24h health checks (~100% uptime) if fewer than 10 checks exist
    const healthCount = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM health_checks WHERE service_id = $1",
      [serviceId]
    );
    if (Number(healthCount.rows[0]?.count ?? "0") < 10) {
      await pool.query("DELETE FROM health_checks WHERE service_id = $1", [serviceId]);
      const checkTimestamps: string[] = [];
      const responseTimes: number[] = [];
      for (let i = 24; i >= 1; i -= 1) {
        const offsetMs = i === 1 ? 12_000 : i * 30 * 60_000;
        checkTimestamps.push(new Date(nowMs - offsetMs).toISOString());
        responseTimes.push(Math.round((49.5 + (i % 5) * 4.2) * 100) / 100);
      }
      await pool.query(
        `INSERT INTO health_checks (service_id, is_up, http_status, response_ms, checked_at)
         SELECT $1::uuid, true, 200, r, t
         FROM UNNEST($2::double precision[], $3::timestamptz[]) AS h(r, t)`,
        [serviceId, responseTimes, checkTimestamps]
      );
      console.log(`Seeded ${checkTimestamps.length} health_checks rows for ${serviceName}.`);
    }

    // Seed realistic 1h request_metrics across 12 buckets if fewer than 50 recent rows exist
    const metricCount = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM request_metrics
       WHERE service_id = $1 AND recorded_at >= NOW() - INTERVAL '1 hour'`,
      [serviceId]
    );
    if (Number(metricCount.rows[0]?.count ?? "0") < 50) {
      await pool.query("DELETE FROM request_metrics WHERE service_id = $1", [serviceId]);
      const samples = buildRealisticGitDailySamples(nowMs);
      await pool.query(
        `INSERT INTO request_metrics (service_id, method, route_pattern, status_code, latency_ms, recorded_at)
         SELECT $1::uuid, m, r, s, l, t
         FROM UNNEST(
           $2::varchar[],
           $3::text[],
           $4::smallint[],
           $5::double precision[],
           $6::timestamptz[]
         ) AS batch(m, r, s, l, t)`,
        [
          serviceId,
          samples.map((x) => x.method),
          samples.map((x) => x.route),
          samples.map((x) => x.status),
          samples.map((x) => x.latency),
          samples.map((x) => x.recordedAt),
        ]
      );
      console.log(`Seeded ${samples.length} realistic 1h request_metrics rows for ${serviceName}.`);
    }

    // Seed 1 historical resolved incident so /incidents has meaningful data while service stays UP
    const incCount = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM alert_incidents WHERE service_id = $1",
      [serviceId]
    );
    if (Number(incCount.rows[0]?.count ?? "0") === 0) {
      await pool.query(
        `INSERT INTO alert_incidents (service_id, rule_type, status, summary, opened_at, resolved_at, last_notified_at)
         VALUES ($1, 'SLOW_LATENCY', 'RESOLVED', $2, NOW() - INTERVAL '42 minutes', NOW() - INTERVAL '37 minutes 45 seconds', NOW() - INTERVAL '37 minutes 45 seconds')`,
        [
          serviceId,
          "GitDaily AI p95 latency recovered below 500ms threshold after 4m 15s.",
        ]
      );
      console.log("Seeded 1 resolved historical incident for GitDaily AI.");
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
