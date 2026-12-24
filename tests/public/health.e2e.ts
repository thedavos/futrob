import { test } from "@e2e-dev/web";
import { expect } from "e2e";

test("PRO-07 · El BFF, la API, Postgres y auth responden sin sesión", async ({ app, request }) => {
  const local = app.baseUrl === "http://localhost:3000";
  const api = local ? "http://localhost:8787" : "https://api.staging.futrob.com";
  const auth = local ? "http://localhost:8788" : "https://auth.staging.futrob.com";
  const product = { ok: true, service: "futrob", apiVersion: "v1" };
  for (const [url, expected] of [
    ["/api/v1/meta/ping", product],
    ["/api/auth/get-session", null],
    [api + "/v1/meta/health", { ...product, db: "ok" }],
    [auth + "/meta/health", { ok: true, service: "futrob-auth" }],
  ] as const) {
    const response = await request.get(url, { redirect: "error" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expected);
  }
});
