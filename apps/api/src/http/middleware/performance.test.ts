import { performanceDiagnosticsResponseSchema } from "@futrob/api-contracts";
import { describe, expect, it } from "vite-plus/test";
import { createApp } from "@/app.ts";
import type { CorrelationLogEntry } from "@/context/request-correlation.ts";
import { createModules } from "@/di/create-modules.ts";
import { expectMatchesOpenApi } from "@/http/contract/openapi-contract.ts";
import { INTERNAL_JOB_SECRET, stubFetch } from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";

const BFF_SECRET = "test-bff-secret";
const DIAGNOSTICS = "/api/v1/internal/diagnostics/performance";

function buildMeasuredApp(options: { readonly serverTimingEnabled?: boolean } = {}) {
  const entries: CorrelationLogEntry[] = [];
  const app = createApp({
    modules: createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: undefined,
    }),
    checkDbHealth: () => Promise.resolve("skipped"),
    internalJobSecret: INTERNAL_JOB_SECRET,
    bffServiceSecret: BFF_SECRET,
    correlationLogger: { info: (entry) => entries.push(entry), error: () => undefined },
    ...options,
  });
  const diagnostics = (secret: string | null) =>
    app.request(DIAGNOSTICS, {
      headers: secret === null ? {} : { Authorization: `Bearer ${secret}` },
    });
  return { app, entries, diagnostics };
}

describe("performance diagnostics", () => {
  it("groups requests by route template, never by requested path", async () => {
    const { app, entries, diagnostics } = buildMeasuredApp();
    await app.request("/api/v1/public/organizations/club-uno/competitions/copa-1");
    await app.request("/api/v1/public/organizations/club-dos/competitions/copa-2");
    await app.request("/api/v1/organizations/mine");
    await app.request("/api/v1/nope/ana@club.mx");

    const response = await diagnostics(INTERNAL_JOB_SECRET);

    expect(response.headers.get("cache-control")).toBe("no-store");
    await expectMatchesOpenApi(response.clone(), "get", "/internal/diagnostics/performance");
    const body = await parseResponse(performanceDiagnosticsResponseSchema, response);
    expect(body.pools).toEqual([]);
    expect(Object.fromEntries(body.routes.map((route) => [route.route, route.requests]))).toEqual({
      "/api/v1/public/organizations/:organizationSlug/competitions/:competitionKey": 2,
      "/api/v1/organizations/mine": 1,
      unmatched: 1,
    });
    expect(JSON.stringify(body)).not.toMatch(/club-uno|copa-1|ana@club/);
    expect(entries[0]).toMatchObject({
      event: "http.request.completed",
      route: "/api/v1/public/organizations/:organizationSlug/competitions/:competitionKey",
      queries: 0,
      poolWaitMs: 0,
    });
  });

  it.each([
    ["an anonymous caller", null],
    ["the web BFF", BFF_SECRET],
    ["a user session token", "session-token"],
  ])("refuses %s", async (_name, secret) => {
    const response = await buildMeasuredApp().diagnostics(secret);
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain("routes");
  });

  it("sends Server-Timing only when the environment asks for it", async () => {
    const path = "/api/v1/public/plans";
    const off = await buildMeasuredApp().app.request(path);
    const on = await buildMeasuredApp({ serverTimingEnabled: true }).app.request(path);

    expect(off.headers.has("server-timing")).toBe(false);
    expect(on.headers.get("server-timing")).toMatch(
      /^total;dur=[\d.]+, db;dur=[\d.]+;desc="0 queries", pool;dur=[\d.]+$/,
    );
  });
});
