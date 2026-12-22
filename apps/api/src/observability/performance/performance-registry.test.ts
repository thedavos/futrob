import { describe, expect, it } from "vite-plus/test";
import { PerformanceRegistry } from "./performance-registry.ts";

describe("PerformanceRegistry", () => {
  it("summarizes the newest samples of a route and counts every request", () => {
    const registry = new PerformanceRegistry({ now: () => new Date(0) });
    const record = (durationMs: number, status = 200) =>
      registry.recordRequest({
        method: "GET",
        route: "/teams",
        status,
        durationMs,
        queries: 3,
        poolWaitMs: 0,
      });
    // Pushed out of the window by the 256 samples below.
    record(9_000, 503);
    for (let sample = 0; sample < 256; sample += 1) record((sample % 100) + 1);

    const [route] = registry.snapshot().routes;
    expect(route).toMatchObject({ requests: 257, serverErrors: 1, samples: 256 });
    expect(route?.durationMs.max).toBe(100);
    expect(route?.durationMs.p95).toBeGreaterThan(90);
    expect(route?.queries).toEqual({ p50: 3, p95: 3, max: 3 });
  });

  it("lists the slowest route first", () => {
    const registry = new PerformanceRegistry({ now: () => new Date(0) });
    for (const [route, durationMs] of [
      ["/fast", 2],
      ["/slow", 40],
    ] as const) {
      registry.recordRequest({
        method: "GET",
        route,
        status: 200,
        durationMs,
        queries: 0,
        poolWaitMs: 0,
      });
    }
    expect(registry.snapshot().routes.map((item) => item.route)).toEqual(["/slow", "/fast"]);
  });
});
