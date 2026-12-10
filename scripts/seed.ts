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

async function main(): Promise<void> {
  const pool = createScriptPool();
  try {
    const serviceName = "GitDaily AI";
    const existing = await pool.query<{ id: string; api_key_prefix: string }>(
      "SELECT id, api_key_prefix FROM services WHERE name = $1 LIMIT 1",
      [serviceName]
    );

    let serviceId: string;
    if (existing.rows.length > 0 && existing.rows[0]) {
      serviceId = existing.rows[0].id;
      console.log(`Seed service already exists: ${serviceName} (id=${serviceId}, prefix=${existing.rows[0].api_key_prefix})`);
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

    const metricCount = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM request_metrics WHERE service_id = $1",
      [serviceId]
    );
    if (Number(metricCount.rows[0]?.count ?? "0") === 0) {
      const samples = [
        { method: "GET", route: "/api/repos", status: 200, latency: 42.5 },
        { method: "GET", route: "/api/repos", status: 200, latency: 58.1 },
        { method: "GET", route: "/api/repos", status: 200, latency: 91.4 },
        { method: "GET", route: "/api/repos", status: 200, latency: 185.2 },
        { method: "GET", route: "/api/repos", status: 500, latency: 412.8 },
        { method: "POST", route: "/api/repos/:id/sync", status: 200, latency: 120.0 },
        { method: "POST", route: "/api/repos/:id/sync", status: 200, latency: 240.5 },
        { method: "POST", route: "/api/repos/:id/sync", status: 502, latency: 620.3 },
      ];
      await pool.query(
        `INSERT INTO request_metrics (service_id, method, route_pattern, status_code, latency_ms)
         SELECT $1::uuid, m, r, s, l
         FROM UNNEST($2::varchar[], $3::text[], $4::smallint[], $5::double precision[]) AS t(m, r, s, l)`,
        [
          serviceId,
          samples.map((x) => x.method),
          samples.map((x) => x.route),
          samples.map((x) => x.status),
          samples.map((x) => x.latency),
        ]
      );
      console.log(`Seeded ${samples.length} initial request_metrics rows.`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
