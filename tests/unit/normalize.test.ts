import { describe, expect, it } from "vitest";
import { normalizeRoutePattern } from "@pulsescope/sdk-node";

describe("normalizeRoutePattern", () => {
  it("replaces numeric IDs and UUIDs with :id", () => {
    expect(
      normalizeRoutePattern("/api/repos/550e8400-e29b-41d4-a716-446655440000/commits/4291")
    ).toBe("/api/repos/:id/commits/:id");
  });

  it("replaces 24-char hex object IDs and strips query strings and fragments", () => {
    expect(
      normalizeRoutePattern("/api/users/65a9c1f2b3d4e5f6a7b8c9d0/orders?limit=20&page=2#top")
    ).toBe("/api/users/:id/orders");
  });

  it("extracts pathname from full http/https URLs", () => {
    expect(
      normalizeRoutePattern("https://gitdaily-ai.vercel.app/api/repos/108/sync?force=1")
    ).toBe("/api/repos/:id/sync");
  });

  it("normalizes empty strings and redundant slashes", () => {
    expect(normalizeRoutePattern("")).toBe("/");
    expect(normalizeRoutePattern("///api//health///")).toBe("/api/health");
  });
});
