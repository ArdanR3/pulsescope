import { describe, expect, it } from "vitest";
import {
  ALERT_COOLDOWN_MS,
  IncidentEvaluator,
  formatDowntimeDuration,
  type OpenIncidentRecord,
} from "@worker/incidentEvaluator";

describe("formatDowntimeDuration", () => {
  it("formats seconds, minutes, hours, and days cleanly", () => {
    expect(formatDowntimeDuration(0)).toBe("0s");
    expect(formatDowntimeDuration(45_000)).toBe("45s");
    expect(formatDowntimeDuration(192_000)).toBe("3m 12s");
    expect(formatDowntimeDuration(3_930_000)).toBe("1h 5m 30s");
    expect(formatDowntimeDuration(93_900_000)).toBe("1d 2h 5m");
  });
});

describe("IncidentEvaluator — SERVICE_DOWN state machine", () => {
  const serviceId = "svc-1";
  const serviceName = "BE-JAMPLUS API";
  const t0 = new Date("2026-04-01T10:00:00.000Z");

  it("does not alert on 1st failure, opens on 2nd, suppresses during 15m cooldown, and resolves with downtime duration", () => {
    const evaluator = new IncidentEvaluator();

    // 1st failure: no flapping alert
    const firstFail = evaluator.evaluateServiceDown({
      serviceId,
      serviceName,
      isUp: false,
      httpStatus: 503,
      errorMessage: "HTTP 503",
      openIncident: null,
      now: t0,
    });
    expect(firstFail.action).toBe("NONE");
    expect(firstFail.consecutiveCount).toBe(1);

    // 2nd consecutive failure: open incident and send notification
    const t1 = new Date(t0.getTime() + 30_000);
    const secondFail = evaluator.evaluateServiceDown({
      serviceId,
      serviceName,
      isUp: false,
      httpStatus: 503,
      errorMessage: "HTTP 503",
      openIncident: null,
      now: t1,
    });
    expect(secondFail.action).toBe("OPEN_AND_NOTIFY");
    expect(secondFail.consecutiveCount).toBe(2);
    expect(secondFail.notificationMessage).toContain("SERVICE_DOWN");
    expect(secondFail.notificationMessage).toContain(serviceName);

    const openIncident: OpenIncidentRecord = {
      id: "inc-1",
      serviceId,
      ruleType: "SERVICE_DOWN",
      status: "OPEN",
      summary: secondFail.summary!,
      openedAt: t1,
      lastNotifiedAt: t1,
    };

    // Still down 5 minutes later (within 15-minute cooldown): suppress spam
    const t2 = new Date(t1.getTime() + 5 * 60_000);
    const duringCooldown = evaluator.evaluateServiceDown({
      serviceId,
      serviceName,
      isUp: false,
      httpStatus: 503,
      errorMessage: "HTTP 503",
      openIncident,
      now: t2,
    });
    expect(duringCooldown.action).toBe("SUPPRESS_COOLDOWN");

    // Still down 15 minutes later (cooldown elapsed): re-notify
    const t3 = new Date(t1.getTime() + ALERT_COOLDOWN_MS);
    const afterCooldown = evaluator.evaluateServiceDown({
      serviceId,
      serviceName,
      isUp: false,
      httpStatus: 503,
      errorMessage: "HTTP 503",
      openIncident,
      now: t3,
    });
    expect(afterCooldown.action).toBe("RENOTIFY_COOLDOWN");
    expect(afterCooldown.downtimeFormatted).toBe("15m");

    // Recovers 4m 35s after t3 (total downtime 19m 35s from openedAt t1)
    const t4 = new Date(t3.getTime() + 4 * 60_000 + 35_000);
    const recovered = evaluator.evaluateServiceDown({
      serviceId,
      serviceName,
      isUp: true,
      httpStatus: 200,
      errorMessage: null,
      openIncident: { ...openIncident, lastNotifiedAt: t3 },
      now: t4,
    });
    expect(recovered.action).toBe("RESOLVE_AND_NOTIFY");
    expect(recovered.downtimeMs).toBe(19 * 60_000 + 35_000);
    expect(recovered.downtimeFormatted).toBe("19m 35s");
    expect(recovered.notificationMessage).toContain("RESOLVED");
    expect(recovered.notificationMessage).toContain("19m 35s");
    expect(evaluator.getConsecutiveDownFailures(serviceId)).toBe(0);
  });

  it("resets consecutive failure count when a healthy check interrupts flapping", () => {
    const evaluator = new IncidentEvaluator();

    expect(
      evaluator.evaluateServiceDown({
        serviceId,
        serviceName,
        isUp: false,
        httpStatus: 500,
        errorMessage: "HTTP 500",
        openIncident: null,
        now: t0,
      }).action
    ).toBe("NONE");

    expect(
      evaluator.evaluateServiceDown({
        serviceId,
        serviceName,
        isUp: true,
        httpStatus: 200,
        errorMessage: null,
        openIncident: null,
        now: new Date(t0.getTime() + 30_000),
      }).action
    ).toBe("NONE");

    const nextFail = evaluator.evaluateServiceDown({
      serviceId,
      serviceName,
      isUp: false,
      httpStatus: 502,
      errorMessage: "HTTP 502",
      openIncident: null,
      now: new Date(t0.getTime() + 60_000),
    });
    expect(nextFail.action).toBe("NONE");
    expect(nextFail.consecutiveCount).toBe(1);
  });
});

describe("IncidentEvaluator — SLOW_LATENCY state machine", () => {
  const serviceId = "svc-2";
  const serviceName = "Orders API";
  const thresholdMs = 500;
  const t0 = new Date("2026-04-01T12:00:00.000Z");

  it("opens after 3 consecutive evaluations over threshold, respects 15m cooldown, and resolves when p95 normalizes", () => {
    const evaluator = new IncidentEvaluator();

    // 1st breach -> NONE
    const b1 = evaluator.evaluateSlowLatency({
      serviceId,
      serviceName,
      p95Ms: 620,
      sampleCount: 40,
      thresholdMs,
      openIncident: null,
      now: t0,
    });
    expect(b1.action).toBe("NONE");
    expect(b1.consecutiveCount).toBe(1);

    // 2nd breach -> NONE
    const b2 = evaluator.evaluateSlowLatency({
      serviceId,
      serviceName,
      p95Ms: 710,
      sampleCount: 55,
      thresholdMs,
      openIncident: null,
      now: new Date(t0.getTime() + 30_000),
    });
    expect(b2.action).toBe("NONE");
    expect(b2.consecutiveCount).toBe(2);

    // 3rd consecutive breach -> OPEN_AND_NOTIFY
    const tOpened = new Date(t0.getTime() + 60_000);
    const b3 = evaluator.evaluateSlowLatency({
      serviceId,
      serviceName,
      p95Ms: 845.5,
      sampleCount: 60,
      thresholdMs,
      openIncident: null,
      now: tOpened,
    });
    expect(b3.action).toBe("OPEN_AND_NOTIFY");
    expect(b3.consecutiveCount).toBe(3);
    expect(b3.notificationMessage).toContain("SLOW_LATENCY");
    expect(b3.notificationMessage).toContain("845.5ms");

    const openIncident: OpenIncidentRecord = {
      id: "inc-slow-1",
      serviceId,
      ruleType: "SLOW_LATENCY",
      status: "OPEN",
      summary: b3.summary!,
      openedAt: tOpened,
      lastNotifiedAt: tOpened,
    };

    // 4th breach inside 15-minute cooldown -> SUPPRESS_COOLDOWN
    const b4 = evaluator.evaluateSlowLatency({
      serviceId,
      serviceName,
      p95Ms: 900,
      sampleCount: 50,
      thresholdMs,
      openIncident,
      now: new Date(tOpened.getTime() + 10 * 60_000),
    });
    expect(b4.action).toBe("SUPPRESS_COOLDOWN");

    // Back under threshold after 12 minutes -> RESOLVE_AND_NOTIFY
    const resolved = evaluator.evaluateSlowLatency({
      serviceId,
      serviceName,
      p95Ms: 210.25,
      sampleCount: 45,
      thresholdMs,
      openIncident,
      now: new Date(tOpened.getTime() + 12 * 60_000),
    });
    expect(resolved.action).toBe("RESOLVE_AND_NOTIFY");
    expect(resolved.downtimeFormatted).toBe("12m");
    expect(resolved.notificationMessage).toContain("RESOLVED: SLOW_LATENCY");
    expect(evaluator.getConsecutiveSlowBreaches(serviceId)).toBe(0);
  });

  it("resets breach streak when a normal reading occurs before reaching 3", () => {
    const evaluator = new IncidentEvaluator();

    evaluator.evaluateSlowLatency({
      serviceId,
      serviceName,
      p95Ms: 650,
      sampleCount: 20,
      thresholdMs,
      openIncident: null,
      now: t0,
    });
    evaluator.evaluateSlowLatency({
      serviceId,
      serviceName,
      p95Ms: 680,
      sampleCount: 20,
      thresholdMs,
      openIncident: null,
      now: new Date(t0.getTime() + 30_000),
    });
    evaluator.evaluateSlowLatency({
      serviceId,
      serviceName,
      p95Ms: 300,
      sampleCount: 20,
      thresholdMs,
      openIncident: null,
      now: new Date(t0.getTime() + 60_000),
    });

    const nextBreach = evaluator.evaluateSlowLatency({
      serviceId,
      serviceName,
      p95Ms: 700,
      sampleCount: 20,
      thresholdMs,
      openIncident: null,
      now: new Date(t0.getTime() + 90_000),
    });
    expect(nextBreach.action).toBe("NONE");
    expect(nextBreach.consecutiveCount).toBe(1);
  });
});
