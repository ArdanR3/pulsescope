import { normalizeRoutePattern } from "./normalize.js";

export interface TelemetryEvent {
  method: string;
  routePattern: string;
  statusCode: number;
  latencyMs: number;
  recordedAt: string;
}

export interface RecordMetricInput {
  method: string;
  path: string;
  statusCode: number;
  latencyMs: number;
  recordedAt?: string | Date;
}

export interface PulseScopeClientOptions {
  ingestUrl: string;
  apiKey: string;
  batchSize?: number;
  flushIntervalMs?: number;
  timeoutMs?: number;
  maxBufferSize?: number;
  fetchImpl?: typeof fetch;
  onDrop?: (droppedCount: number, reason: string) => void;
}

export class PulseScopeClient {
  private readonly ingestUrl: string;
  private readonly apiKey: string;
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private readonly timeoutMs: number;
  private readonly maxBufferSize: number;
  private readonly fetchImpl: typeof fetch;
  private readonly onDrop?: (droppedCount: number, reason: string) => void;

  private buffer: TelemetryEvent[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private inFlight = false;
  private closed = false;

  constructor(options: PulseScopeClientOptions) {
    this.ingestUrl = options.ingestUrl;
    this.apiKey = options.apiKey;
    this.batchSize = Math.max(1, Math.min(100, options.batchSize ?? 25));
    this.flushIntervalMs = Math.max(250, options.flushIntervalMs ?? 5000);
    this.timeoutMs = Math.max(100, options.timeoutMs ?? 1500);
    this.maxBufferSize = Math.max(this.batchSize, options.maxBufferSize ?? 250);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.onDrop = options.onDrop;

    this.startTimer();
  }

  private startTimer(): void {
    if (this.timer || this.closed) return;
    this.timer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    // Do not prevent Node.js from exiting cleanly when host process shuts down
    if (typeof this.timer === "object" && "unref" in this.timer && typeof this.timer.unref === "function") {
      this.timer.unref();
    }
  }

  public get bufferedCount(): number {
    return this.buffer.length;
  }

  /**
   * Non-blocking metric capture: pushes to bounded in-memory buffer and triggers
   * an async fire-and-forget flush once batchSize (default 25) is reached.
   */
  public record(input: RecordMetricInput): void {
    if (this.closed) return;

    const latencyMs = Number.isFinite(input.latencyMs) ? Math.max(0, Number(input.latencyMs.toFixed(2))) : 0;
    const statusCode = Math.max(100, Math.min(599, Math.round(input.statusCode)));
    const recordedAt =
      input.recordedAt instanceof Date
        ? input.recordedAt.toISOString()
        : typeof input.recordedAt === "string"
          ? input.recordedAt
          : new Date().toISOString();

    const event: TelemetryEvent = {
      method: input.method.toUpperCase().slice(0, 10),
      routePattern: normalizeRoutePattern(input.path),
      statusCode,
      latencyMs,
      recordedAt,
    };

    if (this.buffer.length >= this.maxBufferSize) {
      const overflow = this.buffer.length - this.maxBufferSize + 1;
      this.buffer.splice(0, overflow);
      this.onDrop?.(overflow, "buffer_overflow");
    }

    this.buffer.push(event);

    if (this.buffer.length >= this.batchSize) {
      void this.flush();
    }
  }

  /**
   * Sends up to batchSize buffered events to the collector with a short AbortController timeout.
   * Never throws into the host application; drops the failed batch safely if collector is unreachable.
   */
  public async flush(): Promise<boolean> {
    if (this.inFlight || this.buffer.length === 0) return false;

    const batch = this.buffer.splice(0, this.batchSize);
    this.inFlight = true;

    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(this.ingestUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
        },
        body: JSON.stringify({ events: batch }),
        signal: controller.signal,
      });

      if (!response.ok) {
        this.onDrop?.(batch.length, `http_${response.status}`);
        return false;
      }
      return true;
    } catch (err) {
      const reason =
        err instanceof Error && err.name === "AbortError" ? "timeout" : "network_error";
      this.onDrop?.(batch.length, reason);
      return false;
    } finally {
      clearTimeout(abortTimer);
      this.inFlight = false;
    }
  }

  public async shutdown(): Promise<void> {
    this.closed = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    while (this.buffer.length > 0) {
      const ok = await this.flush();
      if (!ok) {
        if (this.buffer.length > 0) {
          const remaining = this.buffer.length;
          this.buffer.length = 0;
          this.onDrop?.(remaining, "shutdown_drop");
        }
        break;
      }
    }
  }
}
