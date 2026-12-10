export default function HomePage() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem", maxWidth: "42rem" }}>
      <h1>PulseScope Collector Ready</h1>
      <p>
        Checkpoint 1 backend is active. Send telemetry batches to POST /api/ingest or inspect health
        at GET /api/health. Full dashboard UI will be built in Phase 4.
      </p>
    </main>
  );
}
